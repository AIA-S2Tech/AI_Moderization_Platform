# Workspace models (S2-16), shared - the dashboard (S2-17) imports them for its counts:
#
#   sme_tasks           – questions and validation tasks for subject-matter experts
#   issues              – issues, assumptions, risks, evidence gaps and conflicting evidence
#   action_runs         – each time someone runs an approved action (Run Action)
#   action_run_inputs   – the exact inputs of a run: evidence, artifacts, templates, parameters
#   capability_metrics  – workspace summary numbers produced by AI work (e.g. 1,248 rules extracted)
#
# The tables come from the team lead's Database Design v2 script
# (s2tech_schema_FOR_ALEMBIC_57tables_postgresql.sql), run on each database by hand -
# there is no migration for them in the repo. Keep these classes in step with that script
# and with s2tech_schema_v3_ADD_ONLY_extra_changes_postgresql.sql, run after it (S3-09:
# action_runs.evidence_baseline_id and the last 4 columns of action_run_inputs).
# updated_at is kept current by the set_updated_at() trigger in the script.
#
# artifact_id, evidence_id and action_runs.output_artifact_id point to artifacts /
# evidence_items (app/repositories/models.py). The database enforces those foreign keys;
# they are plain columns here so this module does not depend on the repositories module.
# The same goes for the action_runs columns added by the Prompt Management part of the
# script (scope version, prompt baseline / version, AI provider / model, artifact version).
#
# Counting open items, e.g. Quick Access "SME Tasks" / "Issues & Assumptions":
#   SmeTask.query.filter(SmeTask.project_id == pid, SmeTask.status.in_(OPEN_SME_TASK_STATUSES)).count()
#   Issue.query.filter(Issue.project_id == pid, Issue.status.in_(OPEN_ISSUE_STATUSES)).count()

from sqlalchemy.dialects.postgresql import JSONB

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

ACTION_RUN_STATUSES = ("QUEUED", "RUNNING", "COMPLETED", "FAILED", "CANCELLED", "BLOCKED")
ACTION_RUN_KINDS = ("TEST", "PRODUCTION")                 # a test run does not authorize production use
ACTION_RUN_REVIEW_STATUSES = ("NOT_REVIEWED", "IN_REVIEW", "VALIDATED", "REJECTED")
RUN_INPUT_TYPES = ("EVIDENCE", "ARTIFACT_VERSION", "TEMPLATE_VERSION", "PARAMETER", "CERTIFIED_ITEM")
RUN_INPUT_STATUSES = ("SUPPLIED", "EXCLUDED", "FAILED")   # sent to the AI / not sent / could not be read
METRIC_UNITS = ("PERCENT", "COUNT", "HOURS", "USD", "TEXT")
METRIC_TONES = ("DEFAULT", "RED", "AMBER", "GREEN")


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


class ActionRun(db.Model):
    __tablename__ = "action_runs"

    id = db.Column(db.BigInteger, primary_key=True, autoincrement=True)
    project_id = db.Column(db.BigInteger, db.ForeignKey("projects.id"), nullable=False)
    capability_action_id = db.Column(db.BigInteger, db.ForeignKey("capability_actions.id"), nullable=False)
    status = db.Column(db.String(20), nullable=False, server_default="QUEUED")
    input_params = db.Column(JSONB)                                # evidence ids and options sent to the AI
    output_artifact_id = db.Column(db.BigInteger)                  # FK artifacts.id (in the DB)
    error_message = db.Column(db.Text)
    ai_model = db.Column(db.String(100))
    tokens_used = db.Column(db.Integer)
    cost_usd = db.Column(db.Numeric(10, 4))                        # feeds AI Processing (Est. Cost)
    requested_by = db.Column(db.BigInteger, db.ForeignKey("users.id"), nullable=False)
    requested_at = db.Column(db.DateTime(timezone=True), nullable=False, server_default=db.func.now())
    started_at = db.Column(db.DateTime(timezone=True))
    completed_at = db.Column(db.DateTime(timezone=True))

    # Added by the Prompt Management part of the script.
    run_kind = db.Column(db.String(12), nullable=False, server_default="PRODUCTION")
    scope_version_id = db.Column(db.BigInteger)                    # FK project_scope_versions.id – scope in force when run
    prompt_baseline_id = db.Column(db.BigInteger)                  # FK project_prompt_baselines.id
    prompt_version_id = db.Column(db.BigInteger)                   # FK prompt_versions.id – exact prompt version used
    effective_instructions = db.Column(db.Text)                    # final text sent, after parameters
    effective_instructions_hash = db.Column(db.CHAR(64))
    ai_provider_id = db.Column(db.BigInteger)                      # FK ai_providers.id
    ai_model_id = db.Column(db.BigInteger)                         # FK ai_models.id
    model_settings = db.Column(JSONB)                              # temperature, max tokens …
    tools_enabled = db.Column(JSONB)
    web_access_allowed = db.Column(db.Boolean, nullable=False, server_default=db.false())
    precheck_result = db.Column(JSONB)                             # scope, eligible prompt and inputs checks
    parent_run_id = db.Column(db.BigInteger, db.ForeignKey("action_runs.id"))   # run this one repeats
    rerun_reason = db.Column(db.String(500))
    input_tokens = db.Column(db.Integer)
    output_tokens = db.Column(db.Integer)
    duration_ms = db.Column(db.Integer)
    output_artifact_version_id = db.Column(db.BigInteger)          # FK artifact_versions.id
    review_status = db.Column(db.String(15), nullable=False, server_default="NOT_REVIEWED")
    reviewed_by = db.Column(db.BigInteger, db.ForeignKey("users.id"))
    reviewed_at = db.Column(db.DateTime(timezone=True))
    review_notes = db.Column(db.Text)
    evidence_baseline_id = db.Column(db.BigInteger)                # FK evidence_baselines.id – baseline the run uses (v3)

    action = db.relationship("CapabilityAction")
    inputs = db.relationship(
        "ActionRunInput",
        back_populates="run",
        order_by="ActionRunInput.id",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )

    __table_args__ = (
        db.CheckConstraint(_in_list("status", ACTION_RUN_STATUSES), name="ck_action_runs_status"),
        db.CheckConstraint(_in_list("run_kind", ACTION_RUN_KINDS), name="ck_action_runs_kind"),
        db.CheckConstraint(_in_list("review_status", ACTION_RUN_REVIEW_STATUSES), name="ck_action_runs_review"),
        db.CheckConstraint("parent_run_id IS NULL OR parent_run_id <> id", name="ck_action_runs_parent"),
        db.Index("ix_action_runs_project_id_requested_at", "project_id", "requested_at"),
        db.Index("ix_action_runs_status", "status"),
        db.Index("ix_action_runs_prompt_version", "prompt_version_id"),
        db.Index("ix_action_runs_parent", "parent_run_id"),
        db.Index("ix_action_runs_evidence_baseline", "evidence_baseline_id"),
    )


class ActionRunInput(db.Model):
    """One exact input of a run. The database refuses a SUPPLIED input that may not be used:
    evidence that is not approved, revoked, quarantined or not in the run's baseline, an
    excluded package file, or a certified item that is superseded or withdrawn."""

    __tablename__ = "action_run_inputs"

    id = db.Column(db.BigInteger, primary_key=True, autoincrement=True)
    run_id = db.Column(db.BigInteger, db.ForeignKey("action_runs.id", ondelete="CASCADE"), nullable=False)
    input_type = db.Column(db.String(20), nullable=False)          # says which of the columns below is set
    evidence_item_id = db.Column(db.BigInteger)                    # FK evidence_items.id
    artifact_version_id = db.Column(db.BigInteger)                 # FK artifact_versions.id
    output_template_version_id = db.Column(db.BigInteger)          # FK output_template_versions.id
    param_key = db.Column(db.String(80))
    param_value = db.Column(db.Text)                               # never store secrets
    source_reference = db.Column(db.String(500))
    input_status = db.Column(db.String(10), nullable=False, server_default="SUPPLIED")
    status_reason = db.Column(db.String(500))                      # required when EXCLUDED or FAILED
    evidence_package_file_id = db.Column(db.BigInteger)            # FK evidence_package_files.id – one file of a ZIP
    certified_item_id = db.Column(db.BigInteger)                   # FK certified_items.id

    run = db.relationship("ActionRun", back_populates="inputs")

    __table_args__ = (
        db.CheckConstraint(_in_list("input_type", RUN_INPUT_TYPES), name="ck_action_run_inputs_type"),
        db.CheckConstraint(_in_list("input_status", RUN_INPUT_STATUSES), name="ck_action_run_inputs_status"),
        db.CheckConstraint(
            "input_status = 'SUPPLIED' OR status_reason IS NOT NULL", name="ck_action_run_inputs_reason"
        ),
        db.CheckConstraint(
            "(input_type = 'EVIDENCE' AND evidence_item_id IS NOT NULL)"
            " OR (input_type = 'ARTIFACT_VERSION' AND artifact_version_id IS NOT NULL)"
            " OR (input_type = 'TEMPLATE_VERSION' AND output_template_version_id IS NOT NULL)"
            " OR (input_type = 'PARAMETER' AND param_key IS NOT NULL)"
            " OR (input_type = 'CERTIFIED_ITEM' AND certified_item_id IS NOT NULL)",
            name="ck_action_run_inputs_target",
        ),
        db.Index("ix_action_run_inputs_run", "run_id"),
        db.Index(
            "ix_action_run_inputs_certified",
            "certified_item_id",
            postgresql_where=db.text("certified_item_id IS NOT NULL"),
        ),
    )


class CapabilityMetric(db.Model):
    """One summary number of a workspace, e.g. RULES_EXTRACTED = 1248 (shown as rulesExtracted)."""

    __tablename__ = "capability_metrics"

    id = db.Column(db.BigInteger, primary_key=True, autoincrement=True)
    project_id = db.Column(db.BigInteger, db.ForeignKey("projects.id", ondelete="CASCADE"), nullable=False)
    capability_id = db.Column(db.BigInteger, db.ForeignKey("capabilities.id"), nullable=False)
    metric_key = db.Column(db.String(60), nullable=False)          # e.g. RULES_EXTRACTED
    value_numeric = db.Column(db.Numeric(14, 2))
    value_text = db.Column(db.String(100))                         # e.g. Fair
    unit = db.Column(db.String(10), nullable=False)
    tone = db.Column(db.String(10), nullable=False, server_default="DEFAULT")   # colour of the value
    as_of = db.Column(db.DateTime(timezone=True), nullable=False, server_default=db.func.now())
    updated_by = db.Column(db.BigInteger, db.ForeignKey("users.id"))

    __table_args__ = (
        db.CheckConstraint(_in_list("unit", METRIC_UNITS), name="ck_capability_metrics_unit"),
        db.CheckConstraint(_in_list("tone", METRIC_TONES), name="ck_capability_metrics_tone"),
        db.UniqueConstraint(
            "project_id", "capability_id", "metric_key",
            name="uq_capability_metrics_project_id_capability_id_metric_key",
        ),
    )
