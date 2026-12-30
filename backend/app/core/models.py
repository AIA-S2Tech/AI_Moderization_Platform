# Core models (S2-30), shared by every module - import them from here:
#
#   clients             – client organizations (e.g. State of Example)
#   projects            – one modernization engagement for a client
#   project_members     – who can open a project and in which role
#   capabilities        – the 5 methodology workspaces (reference data, seeded)
#   capability_actions  – the approved actions of each workspace (reference data, seeded)
#   audit_log           – append-only record of important actions (AuditLog.record)
#
# The tables come from the team lead's Database Design v2 script
# (s2tech_schema_FOR_ALEMBIC_57tables_postgresql.sql), run on each database by hand -
# there is no migration for them in the repo. Keep these classes in step with that script.
#
# Defaults that the database sets (identity ids, now() timestamps, status codes) are
# server defaults here, so rows created by the app and by SQL scripts behave the same.
# updated_at is kept current by the set_updated_at() trigger in the script.
#
# projects.methodology_version_id and projects.active_scope_version_id point to the
# scope tables (app/scope/models.py). The database enforces those foreign keys; they
# are plain columns here so this module does not depend on the scope module.

from sqlalchemy.dialects.postgresql import JSONB

from extensions import db

# Status codes (the UI maps codes to labels).
PROJECT_STATUSES = ("DRAFT", "ACTIVE", "CLOSED")                          # record state
PROJECT_PROGRESS = ("NOT_STARTED", "IN_PROGRESS", "ON_HOLD", "COMPLETED")  # context bar
PROJECT_ROLES = ("LEAD", "PRACTITIONER", "SME", "APPROVER", "CLIENT_VIEWER")
CAPABILITY_THEMES = ("NAVY", "RED")


def _in_list(column, values):
    quoted = ", ".join(f"'{v}'" for v in values)
    return f"{column} IN ({quoted})"


def _created_at():
    return db.Column(db.DateTime(timezone=True), nullable=False, server_default=db.func.now())


def _updated_at():
    # The set_updated_at() trigger changes it on every UPDATE; FetchedValue tells
    # SQLAlchemy to re-read it after an update instead of keeping the old value.
    return db.Column(
        db.DateTime(timezone=True),
        nullable=False,
        server_default=db.func.now(),
        server_onupdate=db.FetchedValue(),
    )


class Client(db.Model):
    __tablename__ = "clients"

    id = db.Column(db.BigInteger, primary_key=True, autoincrement=True)
    name = db.Column(db.String(200), nullable=False)               # shown in the context bar
    code = db.Column(db.String(50), nullable=False, unique=True)   # short code, e.g. SOE
    created_at = _created_at()
    updated_at = _updated_at()

    projects = db.relationship("Project", back_populates="client", lazy="dynamic")


class Project(db.Model):
    __tablename__ = "projects"

    id = db.Column(db.BigInteger, primary_key=True, autoincrement=True)
    client_id = db.Column(db.BigInteger, db.ForeignKey("clients.id"), nullable=False, index=True)
    code = db.Column(db.String(50), nullable=False, unique=True)   # e.g. MMIS
    name = db.Column(db.String(200), nullable=False)               # e.g. State Medicaid MMIS
    system_name = db.Column(db.String(200))                        # System / App, e.g. Eligibility Mainframe (ELIG)
    methodology_version = db.Column(db.String(20), nullable=False, server_default="v1.0")
    progress = db.Column(db.String(20), nullable=False, server_default="NOT_STARTED")
    maturity_stage = db.Column(db.String(100))                     # e.g. Discovery → Assessment
    status = db.Column(db.String(20), nullable=False, server_default="ACTIVE")
    project_lead_id = db.Column(db.BigInteger, db.ForeignKey("users.id"))
    description = db.Column(db.Text)
    start_date = db.Column(db.Date)
    target_end_date = db.Column(db.Date)
    archived_at = db.Column(db.DateTime(timezone=True))             # set to hide a finished project
    created_by = db.Column(db.BigInteger, db.ForeignKey("users.id"))  # NULL when created by a script
    created_at = _created_at()
    updated_at = _updated_at()
    methodology_version_id = db.Column(db.BigInteger)              # → methodology_versions (scope)
    active_scope_version_id = db.Column(db.BigInteger)             # → project_scope_versions (scope)

    client = db.relationship("Client", back_populates="projects")
    project_lead = db.relationship("User", foreign_keys=[project_lead_id])
    # Deleting a project removes its members in the database (ON DELETE CASCADE).
    members = db.relationship(
        "ProjectMember",
        back_populates="project",
        lazy="dynamic",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )

    __table_args__ = (
        db.CheckConstraint(_in_list("progress", PROJECT_PROGRESS), name="ck_projects_progress"),
        db.CheckConstraint(_in_list("status", PROJECT_STATUSES), name="ck_projects_status"),
    )


class ProjectMember(db.Model):
    __tablename__ = "project_members"

    id = db.Column(db.BigInteger, primary_key=True, autoincrement=True)
    project_id = db.Column(db.BigInteger, db.ForeignKey("projects.id", ondelete="CASCADE"), nullable=False)
    user_id = db.Column(db.BigInteger, db.ForeignKey("users.id"), nullable=False, index=True)
    project_role = db.Column(db.String(20), nullable=False)        # drives permissions and pickers
    added_by = db.Column(db.BigInteger, db.ForeignKey("users.id"))
    added_at = db.Column(db.DateTime(timezone=True), nullable=False, server_default=db.func.now())

    project = db.relationship("Project", back_populates="members")
    user = db.relationship("User", foreign_keys=[user_id])

    __table_args__ = (
        db.CheckConstraint(_in_list("project_role", PROJECT_ROLES), name="ck_project_members_project_role"),
        db.UniqueConstraint(
            "project_id", "user_id", "project_role",
            name="uq_project_members_project_id_user_id_project_role",
        ),
    )


class Capability(db.Model):
    __tablename__ = "capabilities"

    id = db.Column(db.BigInteger, primary_key=True, autoincrement=True)
    code = db.Column(db.String(50), nullable=False, unique=True)   # URL slug, e.g. legacy-discovery
    sequence_no = db.Column(db.SmallInteger, nullable=False, unique=True)  # 1–5, the numbered circle
    name = db.Column(db.String(100), nullable=False)
    description = db.Column(db.String(300), nullable=False)        # card subtitle
    theme = db.Column(db.String(10), nullable=False)               # workspace colour: NAVY / RED
    is_active = db.Column(db.Boolean, nullable=False, server_default=db.true())

    actions = db.relationship(
        "CapabilityAction",
        back_populates="capability",
        order_by="CapabilityAction.sequence_no",
        lazy="dynamic",
    )

    __table_args__ = (
        db.CheckConstraint(_in_list("theme", CAPABILITY_THEMES), name="ck_capabilities_theme"),
    )


class CapabilityAction(db.Model):
    __tablename__ = "capability_actions"

    id = db.Column(db.BigInteger, primary_key=True, autoincrement=True)
    capability_id = db.Column(db.BigInteger, db.ForeignKey("capabilities.id"), nullable=False)
    code = db.Column(db.String(80), nullable=False)                # e.g. generate-system-overview
    name = db.Column(db.String(150), nullable=False)               # button label
    description = db.Column(db.String(500))
    icon = db.Column(db.String(40))
    sequence_no = db.Column(db.SmallInteger, nullable=False)       # order in the list
    output_artifact_type = db.Column(db.String(40))                # lookup ARTIFACT_TYPE
    is_active = db.Column(db.Boolean, nullable=False, server_default=db.true())

    capability = db.relationship("Capability", back_populates="actions")

    __table_args__ = (
        db.UniqueConstraint("capability_id", "code", name="uq_capability_actions_capability_id_code"),
    )


class AuditLog(db.Model):
    """Append-only record of important actions. Add rows with AuditLog.record(); never update them."""

    __tablename__ = "audit_log"

    id = db.Column(db.BigInteger, primary_key=True, autoincrement=True)
    project_id = db.Column(db.BigInteger, db.ForeignKey("projects.id"))
    entity_type = db.Column(db.String(40), nullable=False)         # EVIDENCE, ARTIFACT, SCOPE_VERSION …
    entity_id = db.Column(db.BigInteger, nullable=False)
    action = db.Column(db.String(40), nullable=False)              # UPLOADED, SUBMITTED, AUTHORIZED …
    actor_id = db.Column(db.BigInteger, db.ForeignKey("users.id"), nullable=False)
    details = db.Column(JSONB)                                     # before / after values
    ip_address = db.Column(db.String(45))
    created_at = _created_at()

    __table_args__ = (
        db.Index("ix_audit_log_project_id_created_at", "project_id", "created_at"),
        db.Index("ix_audit_log_entity_type_entity_id", "entity_type", "entity_id"),
    )

    @classmethod
    def record(cls, *, entity_type, entity_id, action, actor_id, project_id=None, details=None, ip_address=None):
        """Add an audit row to the current session - it is saved with the change it describes."""
        row = cls(
            project_id=project_id,
            entity_type=entity_type,
            entity_id=entity_id,
            action=action,
            actor_id=actor_id,
            details=details,
            ip_address=ip_address,
        )
        db.session.add(row)
        return row
