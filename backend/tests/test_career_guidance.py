import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import models
from app.auth import create_access_token
from app.database import Base, get_db
from app.main import app
from app.services.career_catalog import CAREER_CATALOG, recommend


@pytest.fixture
def guidance_client(monkeypatch):
    monkeypatch.setenv("SECRET_KEY", "career-guidance-test-key")
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestSession = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)
    db = TestSession()
    organizations = [
        models.Organization(id=1, name="First organization"),
        models.Organization(id=2, name="Second organization"),
    ]
    db.add_all(organizations)
    db.add_all([
        models.User(id=1, email="admin@guidance.test", hashed_password="unused", role="admin"),
        models.User(id=2, email="first@guidance.test", hashed_password="unused", role="organization", organization_id=1),
        models.User(id=3, email="second@guidance.test", hashed_password="unused", role="organization", organization_id=2),
    ])
    db.commit()

    def override_get_db():
        yield db

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        test_client.org_headers = {
            "Authorization": f"Bearer {create_access_token({'sub': 'first@guidance.test', 'user_id': 2, 'role': 'organization'})}"
        }
        test_client.other_org_headers = {
            "Authorization": f"Bearer {create_access_token({'sub': 'second@guidance.test', 'user_id': 3, 'role': 'organization'})}"
        }
        test_client.admin_headers = {
            "Authorization": f"Bearer {create_access_token({'sub': 'admin@guidance.test', 'user_id': 1, 'role': 'admin'})}"
        }
        yield test_client, db

    app.dependency_overrides.clear()
    db.close()
    Base.metadata.drop_all(bind=engine)
    engine.dispose()


def _children_and_volunteers(db):
    first = models.Child(org_id=1, age=16, interests="Art", skills="Drawing")
    second = models.Child(org_id=2, age=17, interests="Science", skills="Math")
    volunteer = models.Volunteer(organization_id=1, name="Local mentor", skills="Design")
    foreign_volunteer = models.Volunteer(organization_id=2, name="Other mentor", skills="Science")
    db.add_all([first, second, volunteer, foreign_volunteer])
    db.commit()
    return first, second, volunteer, foreign_volunteer


def test_assessments_are_persisted_and_scoped_to_the_organization(guidance_client):
    client, db = guidance_client
    child, other_child, _, _ = _children_and_volunteers(db)
    payload = {
        "interests": ["Arts and design", "Science and technology"],
        "strengths": ["Curiosity", "Teamwork"],
        "preferred_activities": ["Drawing", "Building"],
        "education_level": "Secondary school",
        "aspirations": "Explore design and engineering.",
    }

    saved = client.post(
        f"/career-guidance/children/{child.id}/assessments",
        json=payload,
        headers=client.org_headers,
    )
    assert saved.status_code == 201
    assert saved.json()["interests"] == payload["interests"]
    assert client.get(
        f"/career-guidance/children/{child.id}/assessments",
        headers=client.org_headers,
    ).json()[0]["aspirations"] == payload["aspirations"]
    assert client.get(
        f"/career-guidance/children/{other_child.id}/assessments",
        headers=client.org_headers,
    ).status_code == 404
    assert db.query(models.CareerAssessment).count() == 1


def test_skill_progress_validates_completion_and_is_organization_scoped(guidance_client):
    client, db = guidance_client
    child, other_child, _, _ = _children_and_volunteers(db)
    created = client.post(
        f"/career-guidance/children/{child.id}/progress",
        json={"skill": "Digital design", "goal": "Finish a portfolio", "progress_percent": 45},
        headers=client.org_headers,
    )
    assert created.status_code == 201
    progress_id = created.json()["id"]

    invalid = client.patch(
        f"/career-guidance/progress/{progress_id}",
        json={"status": "completed"},
        headers=client.org_headers,
    )
    assert invalid.status_code == 422
    completed = client.patch(
        f"/career-guidance/progress/{progress_id}",
        json={"status": "completed", "progress_percent": 100},
        headers=client.org_headers,
    )
    assert completed.status_code == 200
    assert completed.json()["progress_percent"] == 100
    assert client.get(
        f"/career-guidance/children/{other_child.id}/progress",
        headers=client.org_headers,
    ).status_code == 404
    assert db.query(models.CareerProgress).one().updated_by == 2


def test_mentor_assignment_sessions_and_learning_resources_reuse_scoped_records(guidance_client):
    client, db = guidance_client
    child, _, volunteer, foreign_volunteer = _children_and_volunteers(db)

    denied_assignment = client.put(
        f"/career-guidance/children/{child.id}/mentor",
        json={"volunteer_id": foreign_volunteer.id},
        headers=client.org_headers,
    )
    assert denied_assignment.status_code == 404
    assigned = client.put(
        f"/career-guidance/children/{child.id}/mentor",
        json={"volunteer_id": volunteer.id},
        headers=client.org_headers,
    )
    assert assigned.status_code == 200
    assert assigned.json()["volunteer_name"] == "Local mentor"

    session = client.post(
        f"/career-guidance/children/{child.id}/sessions",
        json={
            "scheduled_at": "2030-01-01T10:00:00+00:00",
            "duration_minutes": 45,
            "agenda": "Discuss portfolio goals",
        },
        headers=client.org_headers,
    )
    assert session.status_code == 201
    assert session.json()["volunteer_id"] == volunteer.id
    updated = client.patch(
        f"/career-guidance/sessions/{session.json()['id']}",
        json={"status": "completed", "notes": "Session held"},
        headers=client.org_headers,
    )
    assert updated.status_code == 200
    assert updated.json()["status"] == "completed"

    resource = client.post(
        "/career-guidance/resources",
        json={
            "title": "Reviewed learning link",
            "url": "https://example.org/learning",
            "description": "Organization-reviewed resource",
            "skill_tags": ["Design"],
        },
        headers=client.org_headers,
    )
    assert resource.status_code == 201
    assert len(client.get("/career-guidance/resources", headers=client.org_headers).json()) == 1
    assert client.get("/career-guidance/resources", headers=client.other_org_headers).json() == []
    assert db.query(models.CareerMentorAssignment).one().volunteer_id == volunteer.id
    assert db.query(models.CareerMentorSession).one().notes == "Session held"


def test_career_guidance_requires_authenticated_organization_access(guidance_client):
    client, db = guidance_client
    child, _, _, _ = _children_and_volunteers(db)
    endpoint = f"/career-guidance/children/{child.id}/assessments"

    assert client.get(endpoint).status_code == 401
    assert client.get(endpoint, headers=client.admin_headers).status_code == 403


def _create_assessment(client, child_id, headers):
    return client.post(
        f"/career-guidance/children/{child_id}/assessments",
        json={
            "interests": ["Science and technology"],
            "strengths": ["Curiosity", "Problem solving"],
            "preferred_activities": ["Coding", "Building"],
            "education_level": "Secondary school",
            "aspirations": "Explore software development",
        },
        headers=headers,
    )


def test_catalog_is_curated_and_assessment_matching_is_deterministic():
    assert len(CAREER_CATALOG) >= 12
    assessment = {
        "interests": ["Arts and design"],
        "strengths": ["Creativity"],
        "preferred_activities": ["Drawing"],
        "education_level": "Secondary school",
        "aspirations": "Explore graphic design",
    }

    results = recommend(assessment)
    assert results == recommend(assessment)
    assert results[0]["title"] == "Graphic Designer"
    assert {factor["type"] for factor in results[0]["matching_factors"]} >= {
        "interest", "strength", "preferred_activity", "aspiration", "education_context"
    }
    assert results[0]["learning_resources"]
    assert results[0]["official_information_sources"]
    assert results[0]["alternative_careers"]
    assert recommend({
        "interests": ["Unmatched interest"],
        "strengths": ["Unmatched strength"],
        "preferred_activities": ["Unmatched activity"],
        "education_level": "Secondary school",
        "aspirations": "Unmatched aspiration",
    }) == []


def test_recommendations_require_a_saved_assessment_and_are_organization_scoped(guidance_client):
    client, db = guidance_client
    child, other_child, _, _ = _children_and_volunteers(db)
    missing = client.post(
        f"/career-guidance/children/{child.id}/recommendations/generate",
        headers=client.org_headers,
    )
    assert missing.status_code == 409
    assert client.get("/career-guidance/catalog", headers=client.org_headers).status_code == 200
    assert client.get("/career-guidance/catalog").status_code == 401
    assert client.get(
        f"/career-guidance/children/{other_child.id}/recommendations",
        headers=client.org_headers,
    ).status_code == 404


def test_recommendations_persist_and_repeated_generation_is_idempotent(guidance_client):
    client, db = guidance_client
    child, _, _, _ = _children_and_volunteers(db)
    assert _create_assessment(client, child.id, client.org_headers).status_code == 201

    first = client.post(
        f"/career-guidance/children/{child.id}/recommendations/generate",
        headers=client.org_headers,
    )
    assert first.status_code == 200
    first_body = first.json()
    assert first_body["generated"] is True
    assert first_body["recommendations"]
    assert any(item["title"] == "Software Developer" for item in first_body["recommendations"])
    assert all(item["assessment_id"] for item in first_body["recommendations"])
    saved_count = db.query(models.CareerPathwayRecommendation).count()
    assert saved_count == len(first_body["recommendations"])

    repeated = client.post(
        f"/career-guidance/children/{child.id}/recommendations/generate",
        headers=client.org_headers,
    )
    assert repeated.status_code == 200
    assert repeated.json()["generated"] is False
    assert repeated.json()["recommendations"] == first_body["recommendations"]
    assert db.query(models.CareerPathwayRecommendation).count() == saved_count
    assert client.get(
        f"/career-guidance/children/{child.id}/recommendations",
        headers=client.org_headers,
    ).json()["assessment_id"] == first_body["assessment_id"]


def test_review_and_approved_roadmap_goals_are_persisted_once_and_scoped(guidance_client):
    client, db = guidance_client
    child, other_child, _, _ = _children_and_volunteers(db)
    _create_assessment(client, child.id, client.org_headers)
    generated = client.post(
        f"/career-guidance/children/{child.id}/recommendations/generate",
        headers=client.org_headers,
    ).json()
    software = next(
        item for item in generated["recommendations"] if item["title"] == "Software Developer"
    )
    recommendation_id = software["recommendation_id"]

    unapproved = client.post(
        f"/career-guidance/recommendations/{recommendation_id}/goals",
        headers=client.org_headers,
    )
    assert unapproved.status_code == 409
    assert client.patch(
        f"/career-guidance/recommendations/{recommendation_id}/review",
        json={"review_status": "approved", "review_notes": "Discuss interests with the child."},
        headers=client.org_headers,
    ).json()["review_status"] == "approved"
    stored = db.get(models.CareerPathwayRecommendation, recommendation_id)
    assert stored.reviewed_by == 2
    assert stored.reviewed_at is not None
    assert stored.review_notes == "Discuss interests with the child."

    goals_url = f"/career-guidance/recommendations/{recommendation_id}/goals"
    created = client.post(goals_url, headers=client.org_headers)
    assert created.status_code == 200
    assert created.json()["created"] is True
    assert len(created.json()["goals"]) == len(software["beginner_roadmap"])
    assert client.post(goals_url, headers=client.org_headers).json()["created"] is False
    assert db.query(models.CareerProgress).filter(
        models.CareerProgress.source_recommendation_id == recommendation_id
    ).count() == len(software["beginner_roadmap"])

    assert client.patch(
        f"/career-guidance/recommendations/{recommendation_id}/review",
        json={"review_status": "rejected"},
        headers=client.other_org_headers,
    ).status_code == 404
    assert client.get(
        f"/career-guidance/children/{child.id}/recommendations",
        headers=client.other_org_headers,
    ).status_code == 404
    assert client.post(
        f"/career-guidance/children/{other_child.id}/recommendations/generate",
        headers=client.org_headers,
    ).status_code == 404
