from datetime import date, datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field, FiniteFloat, HttpUrl, field_validator, model_validator


class NeedCreate(BaseModel):
    org_id: Optional[int] = None
    category: str = Field(min_length=1, max_length=200)
    quantity: int = Field(ge=0)
    urgency: Optional[Literal["low", "medium", "high", "critical"]] = "medium"
    title: Optional[str] = Field(default=None, max_length=200)
    description: Optional[str] = Field(default=None, max_length=4000)
    required_by: Optional[datetime] = None
    location: Optional[str] = Field(default=None, max_length=200)
    beneficiaries: Optional[int] = Field(default=None, ge=0, le=100000)
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)


class NeedUpdate(BaseModel):
    category: Optional[str] = Field(default=None, min_length=1, max_length=200)
    quantity: Optional[int] = Field(default=None, ge=0)
    urgency: Optional[Literal["low", "medium", "high", "critical"]] = None
    status: Optional[Literal["pending", "open", "fulfilled", "closed"]] = None
    title: Optional[str] = Field(default=None, max_length=200)
    description: Optional[str] = Field(default=None, max_length=4000)
    required_by: Optional[datetime] = None
    location: Optional[str] = Field(default=None, max_length=200)
    beneficiaries: Optional[int] = Field(default=None, ge=0, le=100000)
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)


class NeedOut(BaseModel):
    # Columns are nullable in PostgreSQL (rows inserted by hand/SQL often leave them empty),
    # so the output model must tolerate NULLs instead of failing the whole list with a 500.
    id: int
    org_id: Optional[int] = None
    category: Optional[str] = None
    quantity: Optional[int] = None
    urgency: Optional[str] = None
    status: Optional[str] = None
    created_at: Optional[datetime] = None
    organization_name: Optional[str] = None
    title: Optional[str] = None
    description: Optional[str] = None
    required_by: Optional[datetime] = None
    location: Optional[str] = None
    beneficiaries: Optional[int] = None
    fulfilled_at: Optional[datetime] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None

    class Config:
        from_attributes = True


class ApproxPosition(BaseModel):
    """A coarse pin (about 11 km grid) - an area, never a street-level location."""
    lat: float
    lon: float


class _NeedBase(BaseModel):
    id: int
    org_id: Optional[int] = None
    category: Optional[str] = None
    quantity: Optional[int] = None
    urgency: Optional[str] = None
    status: Optional[str] = None
    created_at: Optional[datetime] = None
    organization_name: Optional[str] = None
    title: Optional[str] = None
    description: Optional[str] = None
    required_by: Optional[datetime] = None
    beneficiaries: Optional[int] = None
    fulfilled_at: Optional[datetime] = None


class AdminNeedResponse(NeedOut):
    """Admins and the owning organization see the full record, including exact coordinates and address text."""


class OrganizationNeedResponse(NeedOut):
    """Only ever built for the organization that owns the need."""


class DonorNeedResponse(_NeedBase):
    """Donor view: NO exact latitude/longitude and NO address text. Only a coarse area pin."""
    approximate_position: Optional[ApproxPosition] = None


class VolunteerNeedResponse(DonorNeedResponse):
    """Volunteer view of a need. Exact pickup/delivery points are served only by the assigned-delivery workflow."""


class OrganizationCreate(BaseModel):
    name: str
    contact: Optional[str] = None
    legal_name: Optional[str] = Field(default=None, max_length=300)
    authorized_representative_name: Optional[str] = Field(default=None, max_length=200)
    authorized_representative_contact: Optional[str] = Field(default=None, max_length=200)


class OrganizationVerification(BaseModel):
    verified: bool


class OrganizationPaymentOnboarding(BaseModel):
    model_config = ConfigDict(extra="forbid")
    legal_name: str = Field(min_length=2, max_length=300)
    authorized_representative_name: str = Field(min_length=2, max_length=200)
    authorized_representative_contact: str = Field(min_length=5, max_length=200)


class OrganizationPaymentControl(BaseModel):
    payment_enabled: bool
    payment_onboarding_status: Optional[Literal["pending", "submitted", "approved", "completed", "rejected"]] = None
    reason: Optional[str] = Field(default=None, max_length=2000)


class OrganizationOut(BaseModel):
    id: int
    name: str
    contact: Optional[str] = None
    verified: bool = False
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None
    description: Optional[str] = None
    registration_number: Optional[str] = None
    verification_status: str = "pending"
    verification_note: Optional[str] = None
    legal_name: Optional[str] = None
    authorized_representative_name: Optional[str] = None
    authorized_representative_contact: Optional[str] = None
    payment_onboarding_status: str = "pending"
    payment_enabled: bool = False
    payment_disabled_reason: Optional[str] = None

    @field_validator("verified", mode="before")
    @classmethod
    def _none_is_unverified(cls, value):
        return bool(value) if value is not None else False

    class Config:
        from_attributes = True


class DonorCreate(BaseModel):
    name: str
    contact: Optional[str] = None
    preferences: Optional[str] = None
    location: Optional[str] = None


class DonorOut(BaseModel):
    id: int
    name: str
    contact: Optional[str] = None
    preferences: Optional[str] = None
    location: Optional[str] = None

    class Config:
        from_attributes = True


class VolunteerCreate(BaseModel):
    name: str
    contact: Optional[str] = None
    skills: Optional[str] = None
    interests: Optional[str] = None
    availability: Optional[str] = None
    location: Optional[str] = None


class VolunteerOut(BaseModel):
    id: int
    name: str
    contact: Optional[str] = None
    skills: Optional[str] = None
    interests: Optional[str] = None
    availability: Optional[str] = None
    location: Optional[str] = None

    class Config:
        from_attributes = True


class ChildCreate(BaseModel):
    org_id: Optional[int] = None
    age: Optional[int] = Field(default=None, ge=0, le=25)
    interests: Optional[str] = Field(default=None, max_length=2000)
    skills: Optional[str] = Field(default=None, max_length=2000)
    academic_performance: Optional[str] = Field(default=None, max_length=2000)
    full_name: Optional[str] = Field(default=None, max_length=200)
    preferred_name: Optional[str] = Field(default=None, max_length=100)
    date_of_birth: Optional[date] = None
    gender: Optional[Literal["male", "female", "other", "prefer_not_to_say"]] = None
    status: Literal["active", "inactive", "reunited", "transferred"] = "active"
    admission_date: Optional[date] = None
    guardian_name: Optional[str] = Field(default=None, max_length=200)
    guardian_contact: Optional[str] = Field(default=None, max_length=50)
    city: Optional[str] = Field(default=None, max_length=100)
    district: Optional[str] = Field(default=None, max_length=100)
    state: Optional[str] = Field(default=None, max_length=100)
    education_level: Optional[str] = Field(default=None, max_length=100)
    school_name: Optional[str] = Field(default=None, max_length=200)
    grade: Optional[str] = Field(default=None, max_length=80)
    learning_strengths: Optional[str] = Field(default=None, max_length=2000)
    subjects_requiring_support: Optional[str] = Field(default=None, max_length=2000)
    educational_requirements: Optional[str] = Field(default=None, max_length=2000)
    special_talents: Optional[str] = Field(default=None, max_length=2000)
    technical_skills: Optional[str] = Field(default=None, max_length=2000)
    sports_creative_skills: Optional[str] = Field(default=None, max_length=2000)
    career_interests: Optional[str] = Field(default=None, max_length=2000)
    health_status: Optional[str] = Field(default=None, max_length=2000)
    dietary_requirements: Optional[str] = Field(default=None, max_length=2000)
    allergies: Optional[str] = Field(default=None, max_length=2000)
    accessibility_requirements: Optional[str] = Field(default=None, max_length=2000)
    special_support_requirements: Optional[str] = Field(default=None, max_length=2000)
    support_categories: list[Literal[
        "food_nutrition", "education", "medical_assistance", "clothing", "books_stationery",
        "laptop_digital_learning", "transportation", "career_guidance", "other_support",
    ]] = Field(default_factory=list, max_length=9)
    support_description: Optional[str] = Field(default=None, max_length=4000)
    priority: Literal["low", "medium", "high", "urgent"] = "medium"
    required_resources: Optional[str] = Field(default=None, max_length=2000)
    additional_notes: Optional[str] = Field(default=None, max_length=4000)

    @field_validator("full_name", "preferred_name", "guardian_name", mode="before")
    @classmethod
    def clean_child_names(cls, value):
        return value.strip() or None if isinstance(value, str) else value

    @field_validator(
        "interests", "skills", "academic_performance", "guardian_contact", "city", "district", "state",
        "education_level", "school_name", "grade", "learning_strengths", "subjects_requiring_support",
        "educational_requirements", "special_talents", "technical_skills", "sports_creative_skills",
        "career_interests", "health_status", "dietary_requirements", "allergies",
        "accessibility_requirements", "special_support_requirements", "support_description",
        "required_resources", "additional_notes",
        mode="before",
    )
    @classmethod
    def clean_profile_text(cls, value):
        return value.strip() or None if isinstance(value, str) else value

    @field_validator("date_of_birth", "admission_date")
    @classmethod
    def reject_future_dates(cls, value):
        if value is not None and value > date.today():
            raise ValueError("Date cannot be in the future")
        return value

    @model_validator(mode="after")
    def require_date_of_birth_or_legacy_age(self):
        if self.date_of_birth is None and self.age is None:
            raise ValueError("Date of birth is required")
        if self.date_of_birth is not None and not self.full_name:
            raise ValueError("Full name is required when a date of birth is provided")
        if self.date_of_birth is not None:
            today = date.today()
            calculated_age = today.year - self.date_of_birth.year - ((today.month, today.day) < (self.date_of_birth.month, self.date_of_birth.day))
            if calculated_age > 25:
                raise ValueError("Child profiles cannot be older than 25 years")
            if self.age is not None and self.age != calculated_age:
                raise ValueError("Age is calculated from date of birth")
        return self


class ChildUpdate(ChildCreate):
    org_id: Optional[int] = None
    age: Optional[int] = Field(default=None, ge=0, le=25)
    status: Optional[Literal["active", "inactive", "reunited", "transferred"]] = None
    priority: Optional[Literal["low", "medium", "high", "urgent"]] = None

    @model_validator(mode="after")
    def require_date_of_birth_or_legacy_age(self):
        if not self.model_fields_set:
            raise ValueError("At least one field is required")
        if "full_name" in self.model_fields_set and not self.full_name:
            raise ValueError("Full name cannot be empty")
        if self.date_of_birth is not None:
            today = date.today()
            calculated_age = today.year - self.date_of_birth.year - ((today.month, today.day) < (self.date_of_birth.month, self.date_of_birth.day))
            if calculated_age > 25:
                raise ValueError("Child profiles cannot be older than 25 years")
            if "age" in self.model_fields_set and self.age is not None and self.age != calculated_age:
                raise ValueError("Age is calculated from date of birth")
        return self


class ChildListOut(BaseModel):
    id: int
    org_id: Optional[int] = None
    age: Optional[int] = None
    full_name: Optional[str] = None
    preferred_name: Optional[str] = None
    date_of_birth: Optional[date] = None
    status: Optional[str] = None
    interests: Optional[str] = None
    skills: Optional[str] = None
    academic_performance: Optional[str] = None
    education_level: Optional[str] = None
    school_name: Optional[str] = None
    grade: Optional[str] = None
    support_categories: Optional[list[str]] = None
    priority: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class ChildOut(BaseModel):
    id: int
    org_id: Optional[int] = None
    organization_name: Optional[str] = None
    age: Optional[int] = None
    interests: Optional[str] = None
    skills: Optional[str] = None
    academic_performance: Optional[str] = None
    full_name: Optional[str] = None
    preferred_name: Optional[str] = None
    date_of_birth: Optional[date] = None
    gender: Optional[str] = None
    status: Optional[str] = None
    admission_date: Optional[date] = None
    guardian_name: Optional[str] = None
    guardian_contact: Optional[str] = None
    city: Optional[str] = None
    district: Optional[str] = None
    state: Optional[str] = None
    education_level: Optional[str] = None
    school_name: Optional[str] = None
    grade: Optional[str] = None
    learning_strengths: Optional[str] = None
    subjects_requiring_support: Optional[str] = None
    educational_requirements: Optional[str] = None
    special_talents: Optional[str] = None
    technical_skills: Optional[str] = None
    sports_creative_skills: Optional[str] = None
    career_interests: Optional[str] = None
    health_status: Optional[str] = None
    dietary_requirements: Optional[str] = None
    allergies: Optional[str] = None
    accessibility_requirements: Optional[str] = None
    special_support_requirements: Optional[str] = None
    support_categories: Optional[list[str]] = None
    support_description: Optional[str] = None
    priority: Optional[str] = None
    required_resources: Optional[str] = None
    additional_notes: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class UserRegister(BaseModel):
    email: EmailStr
    password: str = Field(min_length=12, max_length=128)
    role: Literal["organization", "donor", "volunteer", "admin"] = "organization"
    name: Optional[str] = Field(default=None, min_length=1, max_length=200)
    organization_name: Optional[str] = Field(default=None, min_length=1, max_length=200)
    contact: Optional[str] = Field(default=None, max_length=300)
    location: Optional[str] = Field(default=None, max_length=200)
    skills: Optional[str] = Field(default=None, max_length=2000)
    preferences: Optional[str] = Field(default=None, max_length=2000)
    availability: Optional[str] = Field(default=None, max_length=300)
    phone_country_code: Optional[str] = Field(default=None, max_length=6)
    phone: Optional[str] = Field(default=None, max_length=30)

    @field_validator("role", mode="before")
    @classmethod
    def prevent_public_admin_assignment(cls, value):
        return "organization" if value == "admin" else value

    @model_validator(mode="after")
    def require_role_profile(self):
        if self.role in ("donor", "volunteer") and not self.name:
            raise ValueError("name is required for donor and volunteer accounts")
        return self

    @model_validator(mode="after")
    def normalise_phone(self):
        """Store the mobile number as E.164 (e.g. +919876543210) or refuse it. Indian numbers must be 10 digits starting 6-9."""
        if self.phone is None or not self.phone.strip():
            self.phone = None
            return self
        from .services import sms
        number = sms.normalize_phone(self.phone, (self.phone_country_code or "").strip())
        if number is None or not sms.is_valid_mobile(number):
            raise ValueError("Enter a valid mobile number with its country code, for example +91 98765 43210")
        self.phone = number
        return self


class UserLogin(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class PasswordResetRequest(BaseModel):
    email: EmailStr


class PasswordResetComplete(BaseModel):
    token: str = Field(min_length=32, max_length=200)
    new_password: str = Field(min_length=12, max_length=128)


class UserRoleUpdate(BaseModel):
    role: Literal["admin", "organization", "donor", "volunteer"]


class UserOut(BaseModel):
    id: int
    email: str
    role: Optional[str] = "organization"
    display_name: Optional[str] = None
    organization_id: Optional[int] = None
    donor_id: Optional[int] = None
    volunteer_id: Optional[int] = None
    created_at: Optional[datetime] = None

    class Config:
        from_attributes = True


class Token(BaseModel):
    access_token: str
    token_type: str


class LoginResponse(Token):
    user: UserOut


class DonationCreate(BaseModel):
    donor_id: Optional[int] = None
    need_id: Optional[int] = None
    amount: Optional[FiniteFloat] = Field(default=None, ge=0)
    resource_description: Optional[str] = Field(default=None, max_length=4000)


class DonationOut(BaseModel):
    id: int
    donor_id: Optional[int]
    need_id: Optional[int]
    amount: Optional[float]
    resource_description: Optional[str]
    timestamp: Optional[datetime]
    donor_name: Optional[str] = None
    need_name: Optional[str] = None
    kind: Optional[str] = None
    status: Optional[str] = None
    delivered_at: Optional[datetime] = None
    confirmed_at: Optional[datetime] = None
    delivery_note: Optional[str] = None

    class Config:
        from_attributes = True


class AssistantAsk(BaseModel):
    question: str = Field(min_length=1, max_length=4000)


class KnowledgeEntryCreate(BaseModel):
    title: str = Field(min_length=1, max_length=300)
    content: str = Field(min_length=1, max_length=20000)
    source: Optional[str] = Field(default=None, max_length=500)


class KnowledgeEntryUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: Optional[str] = Field(default=None, min_length=1, max_length=300)
    content: Optional[str] = Field(default=None, min_length=1, max_length=20000)
    source: Optional[str] = Field(default=None, max_length=500)


class KnowledgeEntryOut(BaseModel):
    id: int
    title: Optional[str]
    content: Optional[str]
    source: Optional[str]
    organization_id: Optional[int] = None
    embedding_model: Optional[str] = None

    class Config:
        from_attributes = True


class CareerProfile(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    age: int = Field(alias="Age", ge=14, le=100)
    gender: str = Field(alias="Gender", min_length=1, max_length=50)
    field_of_study: str = Field(alias="Field_of_Study", min_length=1, max_length=100)
    year_of_study: int = Field(alias="Year_of_Study", ge=0, le=20)
    university_location: str = Field(alias="University_Location", min_length=1, max_length=100)
    gpa: float = Field(alias="GPA", ge=0, le=4)
    relevant_coursework: int = Field(alias="Relevant_Coursework", ge=0, le=1)
    prior_employment: int = Field(alias="Prior_Employment", ge=0, le=1)
    employment_type: str = Field(alias="Employment_Type", min_length=1, max_length=100)
    entrepreneurial_experience: int = Field(alias="Entrepreneurial_Experience", ge=0, le=1)
    startup_participation: int = Field(alias="Startup_Participation", ge=0, le=1)
    career_interests: Literal["Tech", "Finance", "Business", "Design", "Healthcare"] = Field(alias="Career_Interests")
    entrepreneurial_aspirations: str = Field(alias="Entrepreneurial_Aspirations", min_length=1, max_length=100)


class CareerFeedbackCreate(BaseModel):
    decision: Literal["accepted", "modified", "rejected"]
    chosen_career: Optional[str] = Field(default=None, min_length=1, max_length=100)
    comment: Optional[str] = Field(default=None, max_length=2000)

    @model_validator(mode="after")
    def chosen_career_required_for_acceptance(self):
        if self.decision in ("accepted", "modified") and not self.chosen_career:
            raise ValueError("chosen_career is required for accepted or modified decisions")
        return self

class CareerProfileOut(BaseModel):
    child_id: int
    profile_id: int


class CareerRecommendationOut(BaseModel):
    recommendation_id: int
    candidates: list[str]
    model_version: str
    note: str


class CareerAssessmentCreate(BaseModel):
    interests: list[str] = Field(min_length=1, max_length=10)
    strengths: list[str] = Field(min_length=1, max_length=20)
    preferred_activities: list[str] = Field(min_length=1, max_length=20)
    education_level: Optional[str] = Field(default=None, max_length=100)
    aspirations: Optional[str] = Field(default=None, max_length=2000)

    @field_validator("interests", "strengths", "preferred_activities")
    @classmethod
    def clean_assessment_values(cls, values):
        cleaned = [value.strip() for value in values if value.strip()]
        if not cleaned:
            raise ValueError("At least one value is required")
        if any(len(value) > 100 for value in cleaned):
            raise ValueError("Each value must be 100 characters or fewer")
        return cleaned


class CareerPathwayRecommendationReview(BaseModel):
    review_status: Optional[Literal["approved", "rejected"]] = None
    review_notes: Optional[str] = Field(default=None, max_length=2000)

    @model_validator(mode="after")
    def require_review_change(self):
        if not self.model_fields_set:
            raise ValueError("Provide a review status or notes")
        if self.review_status is None and self.review_notes is None:
            raise ValueError("Provide a review status or notes")
        return self


class CareerProgressCreate(BaseModel):
    skill: str = Field(min_length=1, max_length=100)
    goal: str = Field(min_length=1, max_length=300)
    status: Literal["not_started", "in_progress", "completed"] = "not_started"
    progress_percent: int = Field(default=0, ge=0, le=100)
    notes: Optional[str] = Field(default=None, max_length=2000)

    @model_validator(mode="after")
    def completed_goal_is_complete(self):
        if self.status == "completed" and self.progress_percent != 100:
            raise ValueError("Completed goals must have 100 percent progress")
        return self


class CareerProgressUpdate(BaseModel):
    status: Optional[Literal["not_started", "in_progress", "completed"]] = None
    progress_percent: Optional[int] = Field(default=None, ge=0, le=100)
    notes: Optional[str] = Field(default=None, max_length=2000)

    @model_validator(mode="after")
    def require_update(self):
        if not self.model_fields_set:
            raise ValueError("At least one field is required")
        return self


class CareerMentorAssignmentCreate(BaseModel):
    volunteer_id: int = Field(gt=0)


class CareerLearningResourceCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    url: HttpUrl
    description: Optional[str] = Field(default=None, max_length=2000)
    skill_tags: list[str] = Field(default_factory=list, max_length=20)

    @field_validator("skill_tags")
    @classmethod
    def clean_skill_tags(cls, values):
        cleaned = [value.strip() for value in values if value.strip()]
        if any(len(value) > 100 for value in cleaned):
            raise ValueError("Each skill tag must be 100 characters or fewer")
        return cleaned


class CareerMentorSessionCreate(BaseModel):
    scheduled_at: datetime
    duration_minutes: int = Field(ge=15, le=480)
    agenda: Optional[str] = Field(default=None, max_length=500)


class CareerMentorSessionUpdate(BaseModel):
    status: Optional[Literal["scheduled", "completed", "cancelled"]] = None
    notes: Optional[str] = Field(default=None, max_length=2000)

    @model_validator(mode="after")
    def require_update(self):
        if not self.model_fields_set:
            raise ValueError("At least one field is required")
        return self


class FraudScoreRequest(BaseModel):
    features: dict[str, FiniteFloat]


class FraudScoreOut(BaseModel):
    fraud_probability: float
    flagged: bool
    threshold: float
    model_version: str


class AdminRegister(BaseModel):
    email: EmailStr
    password: str = Field(min_length=12, max_length=128)
    full_name: str = Field(min_length=1, max_length=200)
    phone: Optional[str] = Field(default=None, max_length=50)
    designation: Optional[str] = Field(default=None, max_length=200)
    invite_code: str = Field(default="", max_length=200)


class SuggestionReview(BaseModel):
    decision: Literal["approved", "contacted", "rejected"]


class AdminSetup(BaseModel):
    """First administrator of a new installation, created with the one-time setup token from backend/.env."""
    setup_token: str = Field(min_length=1, max_length=500)
    email: EmailStr
    password: str = Field(min_length=12, max_length=128)
    confirm_password: str = Field(min_length=1, max_length=128)
    full_name: str = Field(min_length=1, max_length=200)
    phone: Optional[str] = Field(default=None, max_length=50)
    designation: Optional[str] = Field(default=None, max_length=200)


class AdminCreate(BaseModel):
    """An existing administrator creates another administrator (no invite code needed)."""
    email: EmailStr
    password: str = Field(min_length=12, max_length=128)
    full_name: str = Field(min_length=1, max_length=200)
    phone: Optional[str] = Field(default=None, max_length=50)
    designation: Optional[str] = Field(default=None, max_length=200)


class AdminActive(BaseModel):
    is_active: bool


class AdminDonorIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    contact: Optional[str] = Field(default=None, max_length=200)
    email: Optional[EmailStr] = Field(default=None, max_length=254)
    preferences: Optional[str] = Field(default=None, max_length=1000)
    description: Optional[str] = Field(default=None, max_length=2000)
    location: Optional[str] = Field(default=None, max_length=200)
    organization_id: Optional[int] = None


class AdminDonorPatch(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=200)
    contact: Optional[str] = Field(default=None, max_length=200)
    email: Optional[EmailStr] = Field(default=None, max_length=254)
    preferences: Optional[str] = Field(default=None, max_length=1000)
    description: Optional[str] = Field(default=None, max_length=2000)
    location: Optional[str] = Field(default=None, max_length=200)
    organization_id: Optional[int] = None
    clear_organization: bool = False
