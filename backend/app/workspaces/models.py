# Workspace models (S2-16), shared - the dashboard (S2-17) imports them for its counts:
#
#   sme_tasks  – questions and validation tasks for subject-matter experts
#   issues     – issues, assumptions, risks, evidence gaps and conflicting evidence
#
# The tables come from the team lead's Database Design v2 script
# (s2tech_schema_FOR_ALEMBIC_57tables_postgresql.sql), run on each database by hand -
# there is no migration for them in the repo. Keep these classes in step with that script.
# updated_at is kept current by the set_updated_at() trigger in the script.
#
# artifact_id and evidence_id point to artifacts / evidence_items (app/repositories/
# models.py). The database enforces those foreign keys; they are plain columns here so
# this module does not depend on the repositories module.
#
# Counting open items, e.g. Quick Access "SME Tasks" / "Issues & Assumptions":
#   SmeTask.query.filter(SmeTask.project_id == pid, SmeTask.status.in_(OPEN_SME_TASK_STATUSES)).count()
#   Issue.query.filter(Issue.project_id == pid, Issue.status.in_(OPEN_ISSUE_STATUSES)).count()

from extensions import db
from app.core.models import _created_at, _in_list, _updated_at

# Codes (the UI maps codes to labels).
SME_TASK_PRIORITIES = ("LOW", "MEDIUM", "HIGH")
SME_TASK_STATUSES = ("OPEN", "IN_PROGRESS", "ANSWERED", "CLOSED")
OPEN_SME_TASK_STATUSES = ("OPEN", "IN_PROGRESS")     # still waiting for the SME

ISSUE_TYPES = ("ISSUE", "ASSUMPTION", "RISK", "EVIDENCE_GAP", "CONFLICTING_EVIDENCE")
ISSUE_SEVERITIES = ("CRITICAL", "HIGH", "MEDIUM", "LOW")
ISSUE_STATUSES = ("OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED")
OPEN_ISSUE_STATUSES = ("OPEN", "IN_PROGRESS")         # not resolved or closed yet


class SmeTask(db.Model):
    __tablename__ = "sme_tasks"

    id = db.Column(db.BigInteger, primary_key=True, autoincrement=True)
    project_id = db.Column(db.BigInteger, db.ForeignKey("projects.id"), nullable=False)
    capability_id = db.Column(db.BigInteger, db.ForeignKey("capabilities.id"))  # workspace, if any
    artifact_id = db.Column(db.BigInteger)                         # FK artifacts.id (in the DB)
    title = db.Column(db.String(255), nullable=False)
    question = db.Column(db.Text)
    assigned_to = db.Column(db.BigInteger, db.ForeignKey("users.id"))  # the SME
    priority = db.Column(db.String(10), nullable=False, server_default="MEDIUM")
    status = db.Column(db.String(20), nullable=False, server_default="OPEN")
    due_date = db.Column(db.Date)
    response = db.Column(db.Text)                                  # SME answer
    responded_at = db.Column(db.DateTime(timezone=True))
    created_by = db.Column(db.BigInteger, db.ForeignKey("users.id"), nullable=False)
    created_at = _created_at()
    updated_at = _updated_at()

    project = db.relationship("Project")
    capability = db.relationship("Capability")
    assignee = db.relationship("User", foreign_keys=[assigned_to])
    creator = db.relationship("User", foreign_keys=[created_by])

    __table_args__ = (
        db.CheckConstraint(_in_list("priority", SME_TASK_PRIORITIES), name="ck_sme_tasks_priority"),
        db.CheckConstraint(_in_list("status", SME_TASK_STATUSES), name="ck_sme_tasks_status"),
        db.Index("ix_sme_tasks_project_id_status", "project_id", "status"),
        db.Index("ix_sme_tasks_assigned_to_status", "assigned_to", "status"),
        db.Index("ix_sme_tasks_project_id_capability_id", "project_id", "capability_id"),
    )


class Issue(db.Model):
    __tablename__ = "issues"

    id = db.Column(db.BigInteger, primary_key=True, autoincrement=True)
    project_id = db.Column(db.BigInteger, db.ForeignKey("projects.id"), nullable=False)
    capability_id = db.Column(db.BigInteger, db.ForeignKey("capabilities.id"))  # workspace, if any
    artifact_id = db.Column(db.BigInteger)                         # FK artifacts.id (in the DB)
    evidence_id = db.Column(db.BigInteger)                         # FK evidence_items.id (in the DB)
    issue_type = db.Column(db.String(30), nullable=False)          # ISSUE, ASSUMPTION, RISK, …
    title = db.Column(db.String(255), nullable=False)
    description = db.Column(db.Text)
    severity = db.Column(db.String(10), nullable=False, server_default="MEDIUM")
    status = db.Column(db.String(20), nullable=False, server_default="OPEN")
    owner_id = db.Column(db.BigInteger, db.ForeignKey("users.id"))
    due_date = db.Column(db.Date)
    resolution = db.Column(db.Text)
    resolved_at = db.Column(db.DateTime(timezone=True))
    created_by = db.Column(db.BigInteger, db.ForeignKey("users.id"), nullable=False)
    created_at = _created_at()
    updated_at = _updated_at()

    project = db.relationship("Project")
    capability = db.relationship("Capability")
    owner = db.relationship("User", foreign_keys=[owner_id])
    creator = db.relationship("User", foreign_keys=[created_by])

    __table_args__ = (
        db.CheckConstraint(_in_list("issue_type", ISSUE_TYPES), name="ck_issues_issue_type"),
        db.CheckConstraint(_in_list("severity", ISSUE_SEVERITIES), name="ck_issues_severity"),
        db.CheckConstraint(_in_list("status", ISSUE_STATUSES), name="ck_issues_status"),
        db.Index("ix_issues_project_id_issue_type_status", "project_id", "issue_type", "status"),
        db.Index("ix_issues_project_id_capability_id_status", "project_id", "capability_id", "status"),
    )
