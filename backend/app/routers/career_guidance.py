from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .. import models, schemas
from ..database import get_db
from ..dependencies import get_current_user
from ..services import audit
from ..services.career_catalog import ENGINE_VERSION, public_catalog, recommend


router = APIRouter(prefix="/career-guidance", tags=["career-guidance"])


def _organization_id(user: dict) -> int:
    organization_id = user.get("organization_id")
    if user.get("role") != "organization" or organization_id is None:
        raise HTTPException(status_code=403, detail="Organization access required")
    return int(organization_id)


def _owned_child(db: Session, child_id: int, organization_id: int) -> models.Child:
    child = (
        db.query(models.Child)
        .filter(models.Child.id == child_id, models.Child.org_id == organization_id)
        .first()
    )
    if child is None:
        raise HTTPException(status_code=404, detail="Child not found")
    return child


def _assessment_out(row: models.CareerAssessment) -> dict:
    return {
        "id": row.id,
        "child_id": row.child_id,
        "interests": row.interests,
        "strengths": row.strengths,
        "preferred_activities": row.preferred_activities,
        "education_level": row.education_level,
        "aspirations": row.aspirations,
        "created_at": row.created_at,
    }


def _progress_out(row: models.CareerProgress) -> dict:
    return {
        "id": row.id,
        "child_id": row.child_id,
        "skill": row.skill,
        "goal": row.goal,
        "status": row.status,
        "progress_percent": row.progress_percent,
        "notes": row.notes,
        "source_recommendation_id": row.source_recommendation_id,
        "source_step_index": row.source_step_index,
        "created_at": row.created_at,
        "updated_at": row.updated_at,
    }


def _recommendation_out(row: models.CareerPathwayRecommendation) -> dict:
    return {
        "recommendation_id": row.id,
        "child_id": row.child_id,
        "assessment_id": row.assessment_id,
        "career_key": row.career_key,
        "title": row.career_title,
        "category": row.category,
        "description": row.description,
        "required_skills": row.required_skills,
        "education_pathways": row.education_pathways,
        "beginner_roadmap": row.beginner_roadmap,
        "learning_resources": row.learning_resources,
        "official_information_sources": row.official_information_sources,
        "matching_factors": row.matching_factors,
        "match_explanation": row.match_explanation,
        "skills_to_develop": row.skills_to_develop,
        "alternative_careers": row.alternative_careers,
        "score": row.score,
        "engine_version": row.engine_version,
        "review_status": row.review_status,
        "review_notes": row.review_notes,
        "reviewed_by": row.reviewed_by,
        "reviewed_at": row.reviewed_at,
        "created_at": row.created_at,
    }


def _recommendations_for_assessment(db: Session, assessment_id: int) -> list[models.CareerPathwayRecommendation]:
    return (
        db.query(models.CareerPathwayRecommendation)
        .filter(models.CareerPathwayRecommendation.assessment_id == assessment_id)
        .order_by(models.CareerPathwayRecommendation.score.desc(), models.CareerPathwayRecommendation.id.asc())
        .all()
    )


def _recommendations_out(
    db: Session,
    rows: list[models.CareerPathwayRecommendation],
    organization_id: int,
) -> list[dict]:
    ids = [row.id for row in rows]
    with_goals = set()
    if ids:
        with_goals = {
            recommendation_id
            for (recommendation_id,) in db.query(models.CareerProgress.source_recommendation_id)
            .filter(
                models.CareerProgress.organization_id == organization_id,
                models.CareerProgress.source_recommendation_id.in_(ids),
            )
            .distinct()
            .all()
        }
    results = []
    for row in rows:
        result = _recommendation_out(row)
        result["goals_created"] = row.id in with_goals
        results.append(result)
    return results


def _session_out(row: models.CareerMentorSession, volunteer: models.Volunteer) -> dict:
    return {
        "id": row.id,
        "child_id": row.child_id,
        "volunteer_id": row.volunteer_id,
        "volunteer_name": volunteer.name,
        "scheduled_at": row.scheduled_at,
        "duration_minutes": row.duration_minutes,
        "agenda": row.agenda,
        "status": row.status,
        "notes": row.notes,
        "created_at": row.created_at,
        "updated_at": row.updated_at,
    }


@router.get("/children/{child_id}/assessments")
def list_assessments(
    child_id: int,
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    organization_id = _organization_id(user)
    _owned_child(db, child_id, organization_id)
    rows = (
        db.query(models.CareerAssessment)
        .filter(
            models.CareerAssessment.child_id == child_id,
            models.CareerAssessment.organization_id == organization_id,
        )
        .order_by(models.CareerAssessment.created_at.desc(), models.CareerAssessment.id.desc())
        .all()
    )
    return [_assessment_out(row) for row in rows]


@router.post("/children/{child_id}/assessments", status_code=status.HTTP_201_CREATED)
def create_assessment(
    child_id: int,
    payload: schemas.CareerAssessmentCreate,
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    organization_id = _organization_id(user)
    _owned_child(db, child_id, organization_id)
    row = models.CareerAssessment(
        organization_id=organization_id,
        child_id=child_id,
        created_by=int(user["id"]),
        **payload.model_dump(),
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return _assessment_out(row)


@router.get("/catalog")
def get_career_catalog(user: dict = Depends(get_current_user)):
    _organization_id(user)
    return {"engine_version": ENGINE_VERSION, "careers": public_catalog()}


@router.post("/children/{child_id}/recommendations/generate")
def generate_recommendations(
    child_id: int,
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    organization_id = _organization_id(user)
    _owned_child(db, child_id, organization_id)
    assessment = (
        db.query(models.CareerAssessment)
        .filter(
            models.CareerAssessment.child_id == child_id,
            models.CareerAssessment.organization_id == organization_id,
        )
        .order_by(models.CareerAssessment.created_at.desc(), models.CareerAssessment.id.desc())
        .first()
    )
    if assessment is None:
        raise HTTPException(status_code=409, detail="Save a career assessment before generating recommendations")

    existing = _recommendations_for_assessment(db, assessment.id)
    if existing:
        return {
            "assessment_id": assessment.id,
            "engine_version": ENGINE_VERSION,
            "generated": False,
            "recommendations": _recommendations_out(db, existing, organization_id),
        }

    pathways = recommend({
        "interests": assessment.interests,
        "strengths": assessment.strengths,
        "preferred_activities": assessment.preferred_activities,
        "education_level": assessment.education_level,
        "aspirations": assessment.aspirations,
    })
    rows = [
        models.CareerPathwayRecommendation(
            organization_id=organization_id,
            child_id=child_id,
            assessment_id=assessment.id,
            career_key=pathway["career_key"],
            career_title=pathway["title"],
            category=pathway["category"],
            description=pathway["description"],
            required_skills=pathway["required_skills"],
            education_pathways=pathway["education_pathways"],
            beginner_roadmap=pathway["beginner_roadmap"],
            learning_resources=pathway["learning_resources"],
            official_information_sources=pathway["official_information_sources"],
            matching_factors=pathway["matching_factors"],
            match_explanation=pathway["match_explanation"],
            skills_to_develop=pathway["skills_to_develop"],
            alternative_careers=pathway["alternative_careers"],
            score=pathway["score"],
            engine_version=ENGINE_VERSION,
            review_status="pending",
        )
        for pathway in pathways
    ]
    db.add_all(rows)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        existing = _recommendations_for_assessment(db, assessment.id)
        if not existing:
            raise HTTPException(status_code=409, detail="Recommendations changed concurrently; please refresh") from exc
        return {
            "assessment_id": assessment.id,
            "engine_version": ENGINE_VERSION,
            "generated": False,
            "recommendations": _recommendations_out(db, existing, organization_id),
        }
    for row in rows:
        db.refresh(row)
    audit.record(db, user, "career.recommendations_generated", "career_assessment", assessment.id, {
        "count": len(rows),
        "engine_version": ENGINE_VERSION,
    })
    db.commit()
    return {
        "assessment_id": assessment.id,
        "engine_version": ENGINE_VERSION,
        "generated": True,
        "recommendations": _recommendations_out(db, rows, organization_id),
    }


@router.get("/children/{child_id}/recommendations")
def list_recommendations(
    child_id: int,
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    organization_id = _organization_id(user)
    _owned_child(db, child_id, organization_id)
    assessment = (
        db.query(models.CareerAssessment)
        .filter(
            models.CareerAssessment.child_id == child_id,
            models.CareerAssessment.organization_id == organization_id,
        )
        .order_by(models.CareerAssessment.created_at.desc(), models.CareerAssessment.id.desc())
        .first()
    )
    if assessment is None:
        return {"assessment_id": None, "recommendations": []}
    rows = _recommendations_for_assessment(db, assessment.id)
    return {
        "assessment_id": assessment.id,
        "recommendations": _recommendations_out(db, rows, organization_id),
    }


@router.patch("/recommendations/{recommendation_id}/review")
def review_recommendation(
    recommendation_id: int,
    payload: schemas.CareerPathwayRecommendationReview,
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    organization_id = _organization_id(user)
    row = (
        db.query(models.CareerPathwayRecommendation)
        .filter(
            models.CareerPathwayRecommendation.id == recommendation_id,
            models.CareerPathwayRecommendation.organization_id == organization_id,
        )
        .first()
    )
    if row is None:
        raise HTTPException(status_code=404, detail="Career recommendation not found")
    changes = payload.model_dump(exclude_unset=True)
    if "review_status" in changes and changes["review_status"] is not None:
        row.review_status = changes["review_status"]
    if "review_notes" in changes:
        row.review_notes = (changes["review_notes"] or "").strip() or None
    row.reviewed_by = int(user["id"])
    row.reviewed_at = datetime.now(timezone.utc).replace(tzinfo=None)
    audit.record(db, user, "career.recommendation_reviewed", "career_pathway_recommendation", row.id, {
        "review_status": row.review_status,
        "notes_updated": "review_notes" in changes,
    })
    db.commit()
    db.refresh(row)
    result = _recommendation_out(row)
    result["goals_created"] = db.query(models.CareerProgress.id).filter(
        models.CareerProgress.source_recommendation_id == row.id,
        models.CareerProgress.organization_id == organization_id,
    ).first() is not None
    return result


@router.post("/recommendations/{recommendation_id}/goals")
def create_recommendation_goals(
    recommendation_id: int,
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    organization_id = _organization_id(user)
    row = (
        db.query(models.CareerPathwayRecommendation)
        .filter(
            models.CareerPathwayRecommendation.id == recommendation_id,
            models.CareerPathwayRecommendation.organization_id == organization_id,
        )
        .first()
    )
    if row is None:
        raise HTTPException(status_code=404, detail="Career recommendation not found")
    if row.review_status != "approved":
        raise HTTPException(status_code=409, detail="Approve this recommendation before creating skill goals")

    existing = (
        db.query(models.CareerProgress)
        .filter(
            models.CareerProgress.source_recommendation_id == row.id,
            models.CareerProgress.organization_id == organization_id,
        )
        .order_by(models.CareerProgress.source_step_index.asc())
        .all()
    )
    created = not existing
    if created:
        skills = row.skills_to_develop or row.required_skills or [row.career_title]
        steps = row.beginner_roadmap or []
        goals = [
            models.CareerProgress(
                organization_id=organization_id,
                child_id=row.child_id,
                skill=skills[index % len(skills)][:100],
                goal=step[:300],
                status="not_started",
                progress_percent=0,
                notes=f"Career exploration: {row.career_title}",
                source_recommendation_id=row.id,
                source_step_index=index,
                updated_by=int(user["id"]),
            )
            for index, step in enumerate(steps)
        ]
        if not goals:
            raise HTTPException(status_code=409, detail="This recommendation has no learning roadmap to convert")
        db.add_all(goals)
        try:
            db.commit()
        except IntegrityError as exc:
            db.rollback()
            existing = (
                db.query(models.CareerProgress)
                .filter(
                    models.CareerProgress.source_recommendation_id == row.id,
                    models.CareerProgress.organization_id == organization_id,
                )
                .order_by(models.CareerProgress.source_step_index.asc())
                .all()
            )
            if not existing:
                raise HTTPException(status_code=409, detail="Skill goals changed concurrently; please refresh") from exc
            created = False
        else:
            existing = goals
    audit.record(db, user, "career.recommendation_goals_created", "career_pathway_recommendation", row.id, {
        "goal_count": len(existing),
    })
    db.commit()
    return {"recommendation_id": row.id, "created": created, "goals": [_progress_out(goal) for goal in existing]}


@router.get("/children/{child_id}/progress")
def list_progress(
    child_id: int,
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    organization_id = _organization_id(user)
    _owned_child(db, child_id, organization_id)
    rows = (
        db.query(models.CareerProgress)
        .filter(
            models.CareerProgress.child_id == child_id,
            models.CareerProgress.organization_id == organization_id,
        )
        .order_by(models.CareerProgress.created_at.desc(), models.CareerProgress.id.desc())
        .all()
    )
    return [_progress_out(row) for row in rows]


@router.post("/children/{child_id}/progress", status_code=status.HTTP_201_CREATED)
def create_progress(
    child_id: int,
    payload: schemas.CareerProgressCreate,
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    organization_id = _organization_id(user)
    _owned_child(db, child_id, organization_id)
    row = models.CareerProgress(
        organization_id=organization_id,
        child_id=child_id,
        updated_by=int(user["id"]),
        **payload.model_dump(),
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return _progress_out(row)


@router.patch("/progress/{progress_id}")
def update_progress(
    progress_id: int,
    payload: schemas.CareerProgressUpdate,
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    organization_id = _organization_id(user)
    row = (
        db.query(models.CareerProgress)
        .filter(
            models.CareerProgress.id == progress_id,
            models.CareerProgress.organization_id == organization_id,
        )
        .first()
    )
    if row is None:
        raise HTTPException(status_code=404, detail="Career progress item not found")

    changes = payload.model_dump(exclude_unset=True)
    next_status = changes.get("status", row.status)
    next_progress = changes.get("progress_percent", row.progress_percent)
    if next_status == "completed" and next_progress != 100:
        raise HTTPException(status_code=422, detail="Completed goals must have 100 percent progress")
    for field, value in changes.items():
        setattr(row, field, value)
    row.updated_by = int(user["id"])
    db.commit()
    db.refresh(row)
    return _progress_out(row)


@router.get("/children/{child_id}/mentor")
def get_mentor_assignment(
    child_id: int,
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    organization_id = _organization_id(user)
    _owned_child(db, child_id, organization_id)
    assignment = (
        db.query(models.CareerMentorAssignment)
        .filter(
            models.CareerMentorAssignment.child_id == child_id,
            models.CareerMentorAssignment.organization_id == organization_id,
        )
        .first()
    )
    if assignment is None:
        return None
    volunteer = db.get(models.Volunteer, assignment.volunteer_id)
    if volunteer is None:
        raise HTTPException(status_code=409, detail="Assigned volunteer record is unavailable")
    return {
        "child_id": child_id,
        "volunteer_id": volunteer.id,
        "volunteer_name": volunteer.name,
        "volunteer_skills": volunteer.skills,
        "assigned_at": assignment.assigned_at,
    }


@router.put("/children/{child_id}/mentor")
def assign_mentor(
    child_id: int,
    payload: schemas.CareerMentorAssignmentCreate,
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    organization_id = _organization_id(user)
    _owned_child(db, child_id, organization_id)
    volunteer = (
        db.query(models.Volunteer)
        .filter(
            models.Volunteer.id == payload.volunteer_id,
            models.Volunteer.organization_id == organization_id,
        )
        .first()
    )
    if volunteer is None:
        raise HTTPException(status_code=404, detail="Volunteer not found")
    assignment = (
        db.query(models.CareerMentorAssignment)
        .filter(
            models.CareerMentorAssignment.child_id == child_id,
            models.CareerMentorAssignment.organization_id == organization_id,
        )
        .first()
    )
    if assignment is None:
        assignment = models.CareerMentorAssignment(
            organization_id=organization_id,
            child_id=child_id,
            volunteer_id=volunteer.id,
            assigned_by=int(user["id"]),
        )
        db.add(assignment)
    else:
        assignment.volunteer_id = volunteer.id
        assignment.assigned_by = int(user["id"])
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail="A mentor assignment was changed concurrently") from exc
    db.refresh(assignment)
    return {
        "child_id": child_id,
        "volunteer_id": volunteer.id,
        "volunteer_name": volunteer.name,
        "volunteer_skills": volunteer.skills,
        "assigned_at": assignment.assigned_at,
    }


@router.get("/children/{child_id}/sessions")
def list_mentor_sessions(
    child_id: int,
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    organization_id = _organization_id(user)
    _owned_child(db, child_id, organization_id)
    rows = (
        db.query(models.CareerMentorSession, models.Volunteer)
        .join(models.Volunteer, models.Volunteer.id == models.CareerMentorSession.volunteer_id)
        .filter(
            models.CareerMentorSession.child_id == child_id,
            models.CareerMentorSession.organization_id == organization_id,
        )
        .order_by(models.CareerMentorSession.scheduled_at.desc())
        .all()
    )
    return [_session_out(row, volunteer) for row, volunteer in rows]


@router.post("/children/{child_id}/sessions", status_code=status.HTTP_201_CREATED)
def create_mentor_session(
    child_id: int,
    payload: schemas.CareerMentorSessionCreate,
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    organization_id = _organization_id(user)
    _owned_child(db, child_id, organization_id)
    assignment = (
        db.query(models.CareerMentorAssignment)
        .filter(
            models.CareerMentorAssignment.child_id == child_id,
            models.CareerMentorAssignment.organization_id == organization_id,
        )
        .first()
    )
    if assignment is None:
        raise HTTPException(status_code=409, detail="Assign a mentor before scheduling a session")
    row = models.CareerMentorSession(
        organization_id=organization_id,
        child_id=child_id,
        volunteer_id=assignment.volunteer_id,
        created_by=int(user["id"]),
        **payload.model_dump(),
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    volunteer = db.get(models.Volunteer, row.volunteer_id)
    if volunteer is None:
        raise HTTPException(status_code=409, detail="Assigned volunteer record is unavailable")
    return _session_out(row, volunteer)


@router.patch("/sessions/{session_id}")
def update_mentor_session(
    session_id: int,
    payload: schemas.CareerMentorSessionUpdate,
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    organization_id = _organization_id(user)
    row = (
        db.query(models.CareerMentorSession)
        .filter(
            models.CareerMentorSession.id == session_id,
            models.CareerMentorSession.organization_id == organization_id,
        )
        .first()
    )
    if row is None:
        raise HTTPException(status_code=404, detail="Mentor session not found")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(row, field, value)
    db.commit()
    db.refresh(row)
    volunteer = db.get(models.Volunteer, row.volunteer_id)
    if volunteer is None:
        raise HTTPException(status_code=409, detail="Assigned volunteer record is unavailable")
    return _session_out(row, volunteer)


def _resource_out(row: models.CareerLearningResource) -> dict:
    return {
        "id": row.id,
        "title": row.title,
        "url": row.url,
        "description": row.description,
        "skill_tags": row.skill_tags,
        "created_at": row.created_at,
    }


@router.get("/resources")
def list_learning_resources(
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    organization_id = _organization_id(user)
    rows = (
        db.query(models.CareerLearningResource)
        .filter(models.CareerLearningResource.organization_id == organization_id)
        .order_by(models.CareerLearningResource.created_at.desc())
        .all()
    )
    return [_resource_out(row) for row in rows]


@router.post("/resources", status_code=status.HTTP_201_CREATED)
def create_learning_resource(
    payload: schemas.CareerLearningResourceCreate,
    user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    organization_id = _organization_id(user)
    row = models.CareerLearningResource(
        organization_id=organization_id,
        added_by=int(user["id"]),
        url=str(payload.url),
        **payload.model_dump(exclude={"url"}),
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return _resource_out(row)
