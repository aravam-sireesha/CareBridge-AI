"""Curated, explainable career pathways and deterministic assessment matching."""

ENGINE_VERSION = "career-rules-1.0"

_NCS = {
    "title": "National Career Service",
    "url": "https://www.ncs.gov.in/",
    "description": "Government of India career and employment information portal.",
}
_SWAYAM = {
    "title": "SWAYAM",
    "url": "https://swayam.gov.in/",
    "description": "Government of India online courses across education and skill subjects.",
}
_NPTEL = {
    "title": "NPTEL",
    "url": "https://nptel.ac.in/",
    "description": "Courses from IITs and IISc, including engineering and technology subjects.",
}
_SKILL_INDIA = {
    "title": "Skill India Digital Hub",
    "url": "https://www.skillindiadigital.gov.in/",
    "description": "Government of India vocational learning and skills platform.",
}


def _career(
    key,
    title,
    category,
    description,
    required_skills,
    relevant_interests,
    education_pathways,
    beginner_roadmap,
    learning_resources,
    official_sources,
    interest_terms,
    strength_terms,
    activity_terms,
    aspiration_terms,
    education_stages,
):
    return {
        "career_key": key,
        "title": title,
        "category": category,
        "description": description,
        "required_skills": required_skills,
        "relevant_interests": relevant_interests,
        "education_pathways": education_pathways,
        "beginner_roadmap": beginner_roadmap,
        "learning_resources": learning_resources,
        "official_information_sources": official_sources,
        "_interest_terms": interest_terms,
        "_strength_terms": strength_terms,
        "_activity_terms": activity_terms,
        "_aspiration_terms": aspiration_terms,
        "_education_stages": education_stages,
    }


CAREER_CATALOG = [
    _career(
        "software-developer", "Software Developer", "Technology",
        "Explores how software is planned, built, tested, and improved for real users.",
        ["Programming fundamentals", "Problem solving", "Communication", "Testing"],
        ["Science and technology", "Business and entrepreneurship"],
        ["Explore computing concepts at school", "Build foundations through further study or structured self-learning", "Progress through small supervised projects"],
        ["Try a beginner coding activity", "Learn variables, conditions, and loops", "Build a small project and explain how it works"],
        [{"title": "Python official tutorial", "url": "https://docs.python.org/3/tutorial/", "description": "Official Python language tutorial."}, _NPTEL],
        [_NCS, _NPTEL],
        ["technology", "software", "coding", "computers", "programming"],
        ["problem solving", "curiosity", "persistence", "logic"],
        ["coding", "building", "debugging", "designing", "computers"],
        ["developer", "software", "programming", "coding"],
        ["school", "secondary", "higher_secondary", "post_secondary"],
    ),
    _career(
        "data-analyst", "Data Analyst", "Technology",
        "Explores how data can be organized, checked, and presented to answer questions.",
        ["Numeracy", "Critical thinking", "Spreadsheets", "Data visualization"],
        ["Science and technology", "Business and entrepreneurship", "Public service"],
        ["Strengthen mathematics and digital skills at school", "Explore statistics and spreadsheets", "Continue with relevant further study or projects"],
        ["Ask a question that can be answered with data", "Practice tables, charts, and basic statistics", "Explain one finding using a simple chart"],
        [{"title": "Khan Academy statistics", "url": "https://www.khanacademy.org/math/statistics-probability", "description": "Free lessons in statistics and probability."}, _SWAYAM],
        [_NCS, _SWAYAM],
        ["data", "technology", "science", "analysis", "research"],
        ["numeracy", "curiosity", "detail", "critical thinking", "organization"],
        ["charts", "measuring", "research", "spreadsheets", "comparing"],
        ["analyst", "data", "statistics", "research"],
        ["school", "secondary", "higher_secondary", "post_secondary"],
    ),
    _career(
        "ai-ml-engineer", "AI / Machine Learning Engineer", "Technology",
        "Explores how computer systems learn patterns from data and how people test them responsibly.",
        ["Programming", "Mathematics", "Data literacy", "Responsible technology"],
        ["Science and technology"],
        ["Build mathematics and computing foundations", "Explore programming and introductory statistics", "Study computing or related subjects at an appropriate level"],
        ["Learn basic coding concepts", "Explore patterns with small, safe datasets", "Discuss fairness, privacy, and limits of automated systems"],
        [{"title": "Google Machine Learning Crash Course", "url": "https://developers.google.com/machine-learning/crash-course", "description": "Free introductory machine-learning lessons; prior knowledge guidance is provided on the site."}, _NPTEL],
        [_NCS, _NPTEL],
        ["artificial intelligence", "machine learning", "technology", "computers", "science"],
        ["mathematics", "curiosity", "logic", "problem solving"],
        ["coding", "experiments", "research", "building", "patterns"],
        ["ai", "machine learning", "artificial intelligence", "robotics"],
        ["secondary", "higher_secondary", "post_secondary"],
    ),
    _career(
        "graphic-designer", "Graphic Designer", "Design and Creative Arts",
        "Explores visual communication through layouts, images, typography, and accessible design.",
        ["Visual communication", "Creativity", "Digital tools", "Attention to detail"],
        ["Arts and design", "Business and entrepreneurship"],
        ["Practice drawing and visual communication", "Explore digital design tools", "Build a portfolio through guided projects and feedback"],
        ["Observe how posters communicate", "Practice color, shapes, and layout", "Create and revise a simple design for a real audience"],
        [{"title": "Canva Design School", "url": "https://www.canva.com/designschool/", "description": "Design lessons and tutorials from Canva."}, _SWAYAM],
        [_NCS, _SWAYAM],
        ["design", "art", "creative", "visual", "media"],
        ["creativity", "observation", "detail", "communication"],
        ["drawing", "illustrating", "photography", "making", "designing"],
        ["graphic design", "designer", "visual art", "creative"],
        ["school", "secondary", "higher_secondary", "vocational", "post_secondary"],
    ),
    _career(
        "teacher", "Teacher / Educator", "Education and Community",
        "Explores helping learners understand ideas through explanation, practice, and encouragement.",
        ["Communication", "Patience", "Subject knowledge", "Planning"],
        ["Education", "Public service"],
        ["Explore subjects and peer learning at school", "Build subject knowledge and communication", "Research teacher education pathways with an organization or mentor"],
        ["Explain a topic to a peer", "Prepare a short activity and invite feedback", "Reflect on different ways people learn"],
        [{"title": "DIKSHA", "url": "https://diksha.gov.in/", "description": "India's national platform for school education resources."}, _SWAYAM],
        [_NCS, {"title": "DIKSHA", "url": "https://diksha.gov.in/", "description": "National school education platform."}],
        ["education", "teaching", "learning", "community"],
        ["patience", "communication", "empathy", "organization"],
        ["explaining", "reading", "helping", "presenting", "mentoring"],
        ["teacher", "teaching", "educator", "education"],
        ["school", "secondary", "higher_secondary", "post_secondary"],
    ),
    _career(
        "healthcare-professional", "Healthcare Professional", "Health and Wellbeing",
        "Introduces the broad range of roles that support health, care, research, and wellbeing.",
        ["Empathy", "Communication", "Teamwork", "Science foundations"],
        ["Health and wellbeing", "Science and technology"],
        ["Explore biology and wellbeing at school", "Learn about different health roles from reliable sources", "Discuss local education pathways and requirements with a qualified advisor"],
        ["Learn basic health and safety concepts", "Explore the variety of care and health-science roles", "Talk with a trusted mentor about interests and study options"],
        [_SWAYAM, _NPTEL],
        [_NCS, {"title": "World Health Organization", "url": "https://www.who.int/health-topics", "description": "Public health topic information from WHO."}],
        ["health", "healthcare", "wellbeing", "biology", "care", "medicine"],
        ["empathy", "communication", "teamwork", "carefulness"],
        ["helping", "science", "caring", "observing", "research"],
        ["healthcare", "health professional", "doctor", "nurse", "medical", "health"],
        ["school", "secondary", "higher_secondary", "post_secondary"],
    ),
    _career(
        "entrepreneur", "Entrepreneur", "Business and Enterprise",
        "Explores identifying a community need and responsibly developing a useful product or service.",
        ["Planning", "Creativity", "Communication", "Financial literacy"],
        ["Business and entrepreneurship", "Arts and design"],
        ["Practice teamwork and financial literacy", "Explore how small enterprises serve communities", "Test ideas with guidance before making financial commitments"],
        ["Notice a problem people want solved", "Sketch a simple service or product", "Ask for feedback and consider cost, safety, and impact"],
        [{"title": "Startup India", "url": "https://www.startupindia.gov.in/", "description": "Government of India startup information and learning resources."}, _SWAYAM],
        [_NCS, {"title": "Startup India", "url": "https://www.startupindia.gov.in/", "description": "Government of India startup initiative."}],
        ["business", "entrepreneur", "enterprise", "community", "innovation"],
        ["initiative", "creativity", "planning", "communication", "persistence"],
        ["making", "organizing", "selling", "planning", "solving"],
        ["entrepreneur", "business", "startup", "enterprise"],
        ["school", "secondary", "higher_secondary", "vocational", "post_secondary"],
    ),
    _career(
        "agricultural-specialist", "Agricultural Specialist", "Agriculture and Environment",
        "Explores applying science and practical knowledge to crops, livestock, soil, water, and sustainable food systems.",
        ["Observation", "Science", "Problem solving", "Environmental awareness"],
        ["Environment and agriculture", "Science and technology"],
        ["Explore biology, environment, and local agriculture", "Learn from credible agricultural institutions", "Research local education and practical learning pathways with a mentor"],
        ["Observe a local growing system", "Learn about soil, water, and plant needs", "Explore how agricultural science supports communities"],
        [{"title": "Indian Council of Agricultural Research", "url": "https://icar.org.in/", "description": "India's national agricultural research and education organization."}, _SWAYAM],
        [_NCS, {"title": "ICAR", "url": "https://icar.org.in/", "description": "Official agricultural research and education information."}],
        ["agriculture", "environment", "farming", "plants", "animals", "food"],
        ["observation", "patience", "science", "problem solving"],
        ["gardening", "growing", "outdoors", "experiments", "caring"],
        ["agriculture", "farmer", "farming", "environment", "food systems"],
        ["school", "secondary", "higher_secondary", "vocational", "post_secondary"],
    ),
    _career(
        "electrician", "Electrician", "Skilled Trades",
        "Introduces electrical installation and maintenance as safety-critical work that requires supervised training.",
        ["Safety awareness", "Practical problem solving", "Numeracy", "Careful workmanship"],
        ["Skilled trades", "Science and technology"],
        ["Build basic mathematics and science", "Explore supervised vocational learning options", "Never handle electrical systems without qualified supervision and proper training"],
        ["Learn electrical safety concepts from a trusted source", "Explore basic circuits using safe educational kits", "Ask a qualified mentor about recognized local training routes"],
        [_SKILL_INDIA, _NPTEL],
        [_NCS, _SKILL_INDIA],
        ["trade", "electric", "electrical", "repair", "hands-on"],
        ["carefulness", "practical", "numeracy", "problem solving"],
        ["building", "repairing", "tools", "making", "experiments"],
        ["electrician", "electrical", "electricity", "wiring"],
        ["secondary", "higher_secondary", "vocational"],
    ),
    _career(
        "civil-engineer", "Civil Engineer", "Engineering and Infrastructure",
        "Explores how people plan and improve buildings, roads, water systems, and other infrastructure.",
        ["Mathematics", "Design", "Teamwork", "Problem solving"],
        ["Science and technology", "Environment and agriculture"],
        ["Strengthen mathematics and science at school", "Explore design, structures, and sustainability", "Consider appropriate engineering study pathways with a qualified advisor"],
        ["Observe how local infrastructure works", "Try safe model-building and measurement activities", "Explore how engineers consider people, environment, and safety"],
        [_NPTEL, _SWAYAM],
        [_NCS, _NPTEL],
        ["engineering", "construction", "infrastructure", "structures", "design"],
        ["mathematics", "spatial", "planning", "problem solving", "teamwork"],
        ["building", "measuring", "designing", "drawing", "making"],
        ["civil engineer", "engineering", "construction", "infrastructure"],
        ["secondary", "higher_secondary", "post_secondary"],
    ),
    _career(
        "public-service", "Public Service Careers", "Public Service",
        "Explores roles that help deliver public services and support communities through many different disciplines.",
        ["Integrity", "Communication", "Problem solving", "Civic awareness"],
        ["Public service", "Education", "Business and entrepreneurship"],
        ["Build broad subject knowledge and civic understanding", "Explore the range of public-service roles", "Check current official information with a trusted adult when considering a specific role"],
        ["Learn about a local public service", "Practice clear writing and respectful discussion", "Explore official career information without assuming eligibility"],
        [_NCS, {"title": "Union Public Service Commission", "url": "https://upsc.gov.in/", "description": "Official information for UPSC-administered examinations; check current notices for any specific role."}],
        [_NCS, {"title": "Union Public Service Commission", "url": "https://upsc.gov.in/", "description": "Official examination information; not a guarantee of eligibility or employment."}],
        ["public service", "government", "community", "civic", "policy"],
        ["integrity", "communication", "fairness", "organization"],
        ["helping", "organizing", "writing", "community", "research"],
        ["public service", "government", "civil service", "community service"],
        ["school", "secondary", "higher_secondary", "post_secondary"],
    ),
    _career(
        "skilled-trades", "Skilled Trades", "Skilled Trades",
        "Explores practical occupations such as carpentry, plumbing, welding, and repair, with safety and supervised practice.",
        ["Practical problem solving", "Safety awareness", "Measurement", "Craftsmanship"],
        ["Skilled trades", "Arts and design", "Science and technology"],
        ["Explore practical making and design activities", "Learn about supervised vocational education options", "Research the specific trade and local training guidance with a mentor"],
        ["Practice safe making with suitable supervision", "Learn measurement and material basics", "Talk with a trusted tradesperson or mentor about different trades"],
        [_SKILL_INDIA, _NCS],
        [_NCS, _SKILL_INDIA],
        ["trade", "craft", "hands-on", "repair", "making", "tools"],
        ["practical", "carefulness", "spatial", "problem solving", "craftsmanship"],
        ["building", "repairing", "making", "tools", "designing"],
        ["skilled trade", "carpenter", "plumber", "welder", "craft", "technician"],
        ["school", "secondary", "higher_secondary", "vocational"],
    ),
]


def public_catalog() -> list[dict]:
    """Return user-facing pathway fields without internal matching keywords."""
    internal = {key for key in CAREER_CATALOG[0] if key.startswith("_")}
    return [{key: value for key, value in career.items() if key not in internal} for career in CAREER_CATALOG]


def _contains_any(text: str, terms: list[str]) -> bool:
    normalized = " ".join(text.lower().replace("/", " ").replace("-", " ").split())
    return any(" ".join(term.lower().replace("/", " ").replace("-", " ").split()) in normalized for term in terms)


def _education_stage(value: str | None) -> str | None:
    text = (value or "").lower()
    if any(term in text for term in ("vocational", "iti", "trade", "diploma")):
        return "vocational"
    if any(term in text for term in ("university", "college", "undergraduate", "degree", "post graduate")):
        return "post_secondary"
    if any(term in text for term in ("higher secondary", "senior secondary", "12th", "grade 11", "grade 12")):
        return "higher_secondary"
    if any(term in text for term in ("secondary", "high school", "grade 9", "grade 10")):
        return "secondary"
    if text.strip():
        return "school"
    return None


def _match_factors(assessment: dict, career: dict) -> list[dict]:
    factors = []
    for field, terms, label in (
        ("interests", career["_interest_terms"], "Interest"),
        ("strengths", career["_strength_terms"], "Strength"),
        ("preferred_activities", career["_activity_terms"], "Preferred activity"),
        ("aspirations", career["_aspiration_terms"], "Aspiration"),
    ):
        values = assessment.get(field) or []
        if isinstance(values, str):
            values = [values]
        for value in values:
            if value and _contains_any(str(value), terms):
                factors.append({"type": label.lower().replace(" ", "_"), "evidence": str(value)})

    stage = _education_stage(assessment.get("education_level"))
    if stage and stage in career["_education_stages"]:
        factors.append({"type": "education_context", "evidence": assessment["education_level"]})
    return factors


def recommend(assessment: dict, limit: int = 5) -> list[dict]:
    """Rank pathways only when assessment evidence matches; ties resolve by stable catalogue order."""
    ranked = []
    for index, career in enumerate(CAREER_CATALOG):
        factors = _match_factors(assessment, career)
        if not any(factor["type"] != "education_context" for factor in factors):
            continue
        score = sum(
            {"interest": 3, "strength": 1, "preferred_activity": 2, "aspiration": 4, "education_context": 1}.get(
                factor["type"], 0
            )
            for factor in factors
        )
        ranked.append((score, -index, career, factors))
    ranked.sort(key=lambda result: (result[0], result[1]), reverse=True)

    results = []
    ranked_careers = [item[2] for item in ranked]
    for score, _, career, factors in ranked[:limit]:
        public = {key: value for key, value in career.items() if not key.startswith("_")}
        related = [item["title"] for item in ranked_careers if item["career_key"] != career["career_key"]][:3]
        matched_skills = [
            str(value) for value in (assessment.get("strengths") or [])
            if _contains_any(str(value), career["_strength_terms"])
        ]
        skills_to_develop = [
            skill for skill in career["required_skills"]
            if not _contains_any(" ".join(matched_skills), [skill])
        ][:4]
        if not skills_to_develop:
            skills_to_develop = career["required_skills"][:3]
        results.append({
            **public,
            "score": score,
            "matching_factors": factors,
            "match_explanation": (
                "This pathway is suggested for exploration because the assessment includes "
                + ", ".join(dict.fromkeys(factor["evidence"] for factor in factors))
                + ". This is not a prediction or a decision about the child's future."
            ),
            "skills_to_develop": skills_to_develop,
            "alternative_careers": related,
        })
    return results
