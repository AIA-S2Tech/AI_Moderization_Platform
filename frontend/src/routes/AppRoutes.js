import { Routes, Route, Navigate } from "react-router-dom";
import ProtectedRoute from "../components/common/ProtectedRoute";
import { isAuthenticated } from "../utils/auth";
import { ROUTES, PRIVATE_PAGES } from "../config/routes";

// Public pages
import SignIn from "../pages/SignIn";
import ContactUsPage from "../pages/ContactUsPage";
import ForgotPassword from "../pages/ForgotPassword";
import UserRegister from "../pages/UserRegister";
import AboutPage from "../pages/AboutPage";

// Private pages
import PlaceholderPage from "../pages/PlaceholderPage";
import ProjectDashboardPage from "../pages/dashboard/ProjectDashboardPage";
import CertifiedRepositoryPage from "../pages/repositories/CertifiedRepositoryPage";
import TargetedModernizationPage from "../pages/workspaces/TargetedModernizationPage";
import ModernizationAssessmentWorkspacePage from "../pages/workspaces/ModernizationAssessmentWorkspacePage";
import NotFoundPage from "../pages/NotFoundPage";
import ArtifactRepositoryPage from "../pages/repositories/ArtifactRepositoryPage";
import AiCodeTransformationPage from "../pages/workspaces/AiCodeTransformationPage";
import BusinessRuleIntelligenceWorkspacePage from "../pages/workspaces/BusinessRuleIntelligenceWorkspacePage";
import UiKitPage from "../pages/dev/ui-kit/UiKitPage";
import ProjectScopePage from "../pages/projects/ProjectScopePage";
import ScopeHistoryPage from "../pages/projects/ScopeHistoryPage";
import EvidenceRepositoryPage from "../pages/repositories/EvidenceRepositoryPage";
import PromptManagementPage from "../pages/prompts/PromptManagementPage";
import RepositoriesHubPage from "../pages/repositories/RepositoriesHubPage";
import PromptLibraryPage from "../pages/prompts/PromptLibraryPage";
import LegacyDiscoveryWorkspacePage from "../pages/workspaces/LegacyDiscoveryWorkspacePage";
import CreateProjectPage from "../pages/projects/CreateProjectPage";
import ProjectReviewPage from "../pages/projects/ProjectReviewPage";
import ProjectsPage from "../pages/projects/ProjectsPage";
import ProjectSettingsPage from "../pages/projects/ProjectSettingsPage";
import PromptAssignmentsPage from "../pages/projects/PromptAssignmentsPage";
import EvidenceDetailsPage from "../pages/repositories/EvidenceDetailsPage";
import ArtifactDetailsPage from "../pages/repositories/ArtifactDetailsPage";
import EvidenceIntakeReviewPage from "../pages/repositories/EvidenceIntakeReviewPage";
import EvidenceBaselinesPage from "../pages/repositories/EvidenceBaselinesPage";
import AssignReviewPage from "../pages/repositories/AssignReviewPage";
import MyReviewAssignmentsPage from "../pages/repositories/MyReviewAssignmentsPage";
import PerformReviewPage from "../pages/repositories/PerformReviewPage";
import CertifiedDocumentPage from "../pages/repositories/CertifiedDocumentPage";

// Real page components are registered here as they land; anything not listed
// renders the PlaceholderPage with the title from config/routes.js.
const PAGE_COMPONENTS = {
  [ROUTES.CERTIFIED_REPOSITORY]: CertifiedRepositoryPage, // T-64
  [ROUTES.TARGETED_MODERNIZATION]: TargetedModernizationPage, // T-66
  // [ROUTES.DASHBOARD]: ProjectDashboard,   // T-29
  [ROUTES.DASHBOARD]: ProjectDashboardPage, // T-29
  [ROUTES.ARTIFACT_REPOSITORY]: ArtifactRepositoryPage, // T-63
  [ROUTES.AI_CODE_TRANSFORMATION]: AiCodeTransformationPage, // T-67
  [ROUTES.BUSINESS_RULE_INTELLIGENCE]: BusinessRuleIntelligenceWorkspacePage, // T-22
  [ROUTES.DEV_UI_KIT]: UiKitPage, // T-07
  [ROUTES.PROJECT_NEW_SCOPE]: ProjectScopePage, // S2-09 – setup step 2
  [ROUTES.PROJECT_SCOPE]: ProjectScopePage, // S2-09 – Project Settings › Scope
  [ROUTES.PROJECT_SCOPE_HISTORY]: ScopeHistoryPage, // S2-24
  [ROUTES.MODERNIZATION_ASSESSMENT]: ModernizationAssessmentWorkspacePage, // T-23
  [ROUTES.EVIDENCE_REPOSITORY]: EvidenceRepositoryPage, // T-61
  [ROUTES.PROMPT_FAMILY]: PromptManagementPage, // S2-61
  [ROUTES.REPOSITORIES]: RepositoriesHubPage, // T-65
  [ROUTES.PROMPT_LIBRARY]: PromptLibraryPage, // S2-60 – Prompt Management Screen A
  [ROUTES.LEGACY_DISCOVERY]: LegacyDiscoveryWorkspacePage, // T-21
  [ROUTES.PROJECT_NEW]: CreateProjectPage, // S2-07
  [ROUTES.PROJECT_NEW_REVIEW]: ProjectReviewPage, // S2-12 – setup step 3
  [ROUTES.PROJECTS]: ProjectsPage, // S2-34 – Projects › Create project
  [ROUTES.ADMIN_SETTINGS]: ProjectSettingsPage, // S2-34 – Project Settings › Scope / Scope History
  [ROUTES.PROJECT_PROMPT_ASSIGNMENTS]: PromptAssignmentsPage, // S2-63 – Prompt Management Screen C
  [ROUTES.EVIDENCE_DETAILS]: EvidenceDetailsPage, // S3-08 – Evidence Screen 3
  [ROUTES.ARTIFACT_DETAILS]: ArtifactDetailsPage, // S3-41 – Artifact Screen 2
  [ROUTES.EVIDENCE_INTAKE_REVIEW]: EvidenceIntakeReviewPage, // S3-14 – Evidence Screen 4 (one item)
  [ROUTES.EVIDENCE_BULK_REVIEW]: EvidenceIntakeReviewPage, // S3-14 – Evidence Screen 4 (bulk)
  [ROUTES.EVIDENCE_BASELINES]: EvidenceBaselinesPage, // S3-15 – Evidence Screen 5
  [ROUTES.ARTIFACT_ASSIGN_REVIEW]: AssignReviewPage, // S3-45 – Artifact Screen 3
  [ROUTES.MY_REVIEW_ASSIGNMENTS]: MyReviewAssignmentsPage, // S3-46
  [ROUTES.MY_REVIEW]: PerformReviewPage, // S3-50 – Artifact Screen 4
  [ROUTES.CERTIFIED_DOCUMENT]: CertifiedDocumentPage, // S3-67 – Certified Screen 2
};

const Private = ({ children }) => <ProtectedRoute>{children}</ProtectedRoute>;

const AppRoutes = () => (
  <Routes>
    {/* Home → dashboard */}
    <Route path={ROUTES.ROOT} element={<Navigate to={ROUTES.DASHBOARD} replace />} />

    {/* Private pages (9 pages + repositories hub + nav placeholders) */}
    {PRIVATE_PAGES.map(({ path, title }) => {
      const Page = PAGE_COMPONENTS[path];
      return (
        <Route
          key={path}
          path={path}
          element={<Private>{Page ? <Page /> : <PlaceholderPage title={title} />}</Private>}
        />
      );
    })}

    {/* Public routes */}
    <Route
      path={ROUTES.SIGN_IN}
      element={isAuthenticated() ? <Navigate to={ROUTES.DASHBOARD} replace /> : <SignIn />}
    />
    <Route path={ROUTES.FORGOT_PASSWORD} element={<ForgotPassword />} />
    <Route path={ROUTES.CONTACT_US} element={<ContactUsPage />} />
    <Route path={ROUTES.SIGN_UP} element={<UserRegister />} />
    <Route path={ROUTES.ABOUT} element={<AboutPage />} />

    {/* 404 */}
    <Route path="*" element={<NotFoundPage />} />
  </Routes>
);

export default AppRoutes;
