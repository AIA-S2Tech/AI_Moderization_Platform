# Project scope tables (S2-25).
#
#   projects                  – a project; project_lead_id and status DRAFT / ACTIVE
#   methodology_versions      – e.g. v1.0 (published)
#   deliverables              – the 13 standard deliverables of a methodology version
#   deliverable_actions       – which approved actions serve a deliverable
#   deliverable_prerequisites – deliverables whose output another one needs
#   project_scope_versions    – scope versions of a project (DRAFT / ACTIVE / SUPERSEDED)
#   project_scope_items       – which deliverables a scope version includes
#   project_deliverables      – status of each in-scope deliverable, link to its certified item
#
# Keys follow the frontend config (frontend/src/config/methodology.js) so the APIs
# return the same ids the screens use:
#   deliverables.code          e.g. "system-overview"
#   deliverables.capability    workspace key, e.g. "legacyDiscovery"
#   deliverable_actions.action_key   e.g. "generate-system-overview" (there is no actions table)
# Timestamps are UTC (datetime.utcnow), like the other tables.

from datetime import datetime

from extensions import db

PROJECT_STATUSES = ("DRAFT", "ACTIVE")
SCOPE_STATUSES = ("DRAFT", "ACTIVE", "SUPERSEDED")
# Deliverable statuses shown on Home and the workspace Deliverables tab (S2-02).
DELIVERABLE_STATUSES = ("Not Started", "In Progress", "Complete")


def _in_list(column, values):
    quoted = ", ".join(f"'{v}'" for v in values)
    return f"{column} IN ({quoted})"


class MethodologyVersion(db.Model):
    __tablename__ = "methodology_versions"

    id = db.Column(db.BigInteger, primary_key=True, autoincrement=True)
    label = db.Column(db.String(20), nullable=False, unique=True)   # "v1.0"
    status = db.Column(db.String(20), nullable=False)               # "PUBLISHED"
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)

    deliverables = db.relationship(
        "Deliverable", back_populates="methodology_version", order_by="Deliverable.sort_order"
    )


class Deliverable(db.Model):
    __tablename__ = "deliverables"

    id = db.Column(db.BigInteger, primary_key=True, autoincrement=True)
    methodology_version_id = db.Column(
        db.BigInteger, db.ForeignKey("methodology_versions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    code = db.Column(db.String(100), nullable=False)          # "system-overview"
    name = db.Column(db.String(255), nullable=False)          # "System Overview"
    capability = db.Column(db.String(50), nullable=False, index=True)
    sort_order = db.Column(db.Integer, nullable=False)        # methodology order (1–13)

    methodology_version = db.relationship("MethodologyVersion", back_populates="deliverables")
    actions = db.relationship("DeliverableAction", cascade="all, delete-orphan")
    prerequisites = db.relationship(
        "DeliverablePrerequisite",
        foreign_keys="DeliverablePrerequisite.deliverable_id",
        cascade="all, delete-orphan",
    )

    __table_args__ = (
        db.UniqueConstraint("methodology_version_id", "code", name="uq_deliverables_version_code"),
    )


class DeliverableAction(db.Model):
    """An approved action that serves a deliverable. One action may serve several."""

    __tablename__ = "deliverable_actions"

    deliverable_id = db.Column(
        db.BigInteger, db.ForeignKey("deliverables.id", ondelete="CASCADE"), primary_key=True
    )
    action_key = db.Column(db.String(100), primary_key=True, index=True)


class DeliverablePrerequisite(db.Model):
    """`deliverable` needs the output of `prerequisite`. Only required ones block activation."""

    __tablename__ = "deliverable_prerequisites"

    deliverable_id = db.Column(
        db.BigInteger, db.ForeignKey("deliverables.id", ondelete="CASCADE"), primary_key=True
    )
    prerequisite_id = db.Column(
        db.BigInteger, db.ForeignKey("deliverables.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    is_required = db.Column(db.Boolean, nullable=False, default=True, server_default=db.true())

    prerequisite = db.relationship("Deliverable", foreign_keys=[prerequisite_id])


class Project(db.Model):
    __tablename__ = "projects"

    id = db.Column(db.BigInteger, primary_key=True, autoincrement=True)
    client = db.Column(db.String(255), nullable=False)
    name = db.Column(db.String(255), nullable=False)
    system = db.Column(db.String(255), nullable=True)          # system / application
    methodology_version_id = db.Column(
        db.BigInteger, db.ForeignKey("methodology_versions.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    project_lead_id = db.Column(
        db.BigInteger, db.ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    status = db.Column(db.String(20), nullable=False, default="DRAFT", server_default="DRAFT")

    created_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)

    methodology_version = db.relationship("MethodologyVersion")
    scope_versions = db.relationship(
        "ProjectScopeVersion", back_populates="project", order_by="ProjectScopeVersion.id"
    )

    __table_args__ = (
        db.CheckConstraint(_in_list("status", PROJECT_STATUSES), name="ck_projects_status"),
    )


class ProjectScopeVersion(db.Model):
    __tablename__ = "project_scope_versions"

    id = db.Column(db.BigInteger, primary_key=True, autoincrement=True)
    project_id = db.Column(
        db.BigInteger, db.ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True
    )
    version_label = db.Column(db.String(20), nullable=False)   # "v1.2"
    status = db.Column(db.String(20), nullable=False, default="DRAFT", server_default="DRAFT")
    reason = db.Column(db.Text, nullable=True)
    effective_date = db.Column(db.Date, nullable=True)         # null = pending authorization
    requested_by = db.Column(db.BigInteger, db.ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    authorized_by = db.Column(db.BigInteger, db.ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    authorized_at = db.Column(db.DateTime, nullable=True)

    created_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)

    project = db.relationship("Project", back_populates="scope_versions")
    items = db.relationship("ProjectScopeItem", cascade="all, delete-orphan")

    __table_args__ = (
        db.CheckConstraint(_in_list("status", SCOPE_STATUSES), name="ck_project_scope_versions_status"),
        db.UniqueConstraint("project_id", "version_label", name="uq_project_scope_versions_project_label"),
    )

    @property
    def deliverables(self):
        return [item.deliverable for item in self.items]


class ProjectScopeItem(db.Model):
    """A deliverable included in a scope version (version × deliverable)."""

    __tablename__ = "project_scope_items"

    scope_version_id = db.Column(
        db.BigInteger, db.ForeignKey("project_scope_versions.id", ondelete="CASCADE"), primary_key=True
    )
    deliverable_id = db.Column(
        db.BigInteger, db.ForeignKey("deliverables.id", ondelete="RESTRICT"), primary_key=True, index=True
    )

    deliverable = db.relationship("Deliverable")


class ProjectDeliverable(db.Model):
    """Status of an in-scope deliverable in a project, and the certified item that holds it."""

    __tablename__ = "project_deliverables"

    id = db.Column(db.BigInteger, primary_key=True, autoincrement=True)
    project_id = db.Column(
        db.BigInteger, db.ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True
    )
    deliverable_id = db.Column(
        db.BigInteger, db.ForeignKey("deliverables.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    status = db.Column(db.String(20), nullable=False, default="Not Started", server_default="Not Started")
    certified_item_id = db.Column(
        db.BigInteger, db.ForeignKey("certified_items.id", ondelete="SET NULL"), nullable=True, index=True
    )

    created_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)

    deliverable = db.relationship("Deliverable")

    __table_args__ = (
        db.CheckConstraint(_in_list("status", DELIVERABLE_STATUSES), name="ck_project_deliverables_status"),
        db.UniqueConstraint("project_id", "deliverable_id", name="uq_project_deliverables_project_deliverable"),
    )
