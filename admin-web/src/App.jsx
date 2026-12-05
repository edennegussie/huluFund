import { Navigate, Route, Routes, useParams } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import AdminShell from './components/AdminShell';
import SignInPage from './pages/SignInPage';
import DashboardPage from './pages/DashboardPage';
import StaffPage from './pages/StaffPage';
import UsersPage from './pages/UsersPage';
import UserDetailPage from './pages/UserDetailPage';
import FundraisersPage from './pages/FundraisersPage';
import FundraiserDetailPage from './pages/FundraiserDetailPage';
import FundraiserVerificationPage from './pages/FundraiserVerificationPage';
import FundraiserVerificationDetailPage from './pages/FundraiserVerificationDetailPage';
import {
  ReportedFundraisersPage,
  ReportedCommentsPage,
} from './pages/ReportsPage';
import ReportedFundraiserDetailPage from './pages/ReportedFundraiserDetailPage';
import ReportedCommentDetailPage from './pages/ReportedCommentDetailPage';
import KycPage from './pages/KycPage';
import MessagesPage from './pages/MessagesPage';
import RecycleBinPage from './pages/RecycleBinPage';
import DeactivatedUsersPage from './pages/DeactivatedUsersPage';
import DeactivatedUserDetailPage from './pages/DeactivatedUserDetailPage';

function LegacyCampaignDetailRedirect() {
  const { id } = useParams();
  return <Navigate to={`/fundraisers/${id}`} replace />;
}

function Protected({ children }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="boot-screen">
        <p>Loading console…</p>
      </div>
    );
  }
  if (!user) return <Navigate to="/signin" replace />;
  return children;
}

function RequireSuperAdmin({ children }) {
  const { isSuperAdmin } = useAuth();
  if (!isSuperAdmin) return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  return (
    <Routes>
      <Route path="/signin" element={<SignInPage />} />
      <Route
        path="/"
        element={
          <Protected>
            <AdminShell />
          </Protected>
        }
      >
        <Route index element={<DashboardPage />} />
        <Route path="fundraisers" element={<FundraisersPage />} />
        <Route path="fundraisers/:id" element={<FundraiserDetailPage />} />
        <Route path="users" element={<UsersPage />} />
        <Route path="users/:id" element={<UserDetailPage />} />
        <Route path="verifications/fundraisers" element={<FundraiserVerificationPage />} />
        <Route
          path="verifications/fundraisers/:id"
          element={<FundraiserVerificationDetailPage />}
        />
        <Route path="verifications/identity" element={<KycPage />} />
        <Route path="moderation/fundraisers" element={<ReportedFundraisersPage />} />
        <Route
          path="moderation/fundraisers/:reportId"
          element={<ReportedFundraiserDetailPage />}
        />
        <Route path="moderation/comments" element={<ReportedCommentsPage />} />
        <Route path="moderation/comments/:reportId" element={<ReportedCommentDetailPage />} />
        <Route path="messages" element={<MessagesPage />} />
        <Route path="recycle-bin" element={<RecycleBinPage />} />
        <Route path="deactivated-users" element={<DeactivatedUsersPage />} />
        <Route path="deactivated-users/:id" element={<DeactivatedUserDetailPage />} />
        <Route
          path="staff"
          element={
            <RequireSuperAdmin>
              <StaffPage />
            </RequireSuperAdmin>
          }
        />

        {/* Legacy redirects */}
        <Route path="campaigns" element={<Navigate to="/fundraisers" replace />} />
        <Route path="campaigns/:id" element={<LegacyCampaignDetailRedirect />} />
        <Route path="reports" element={<Navigate to="/moderation/fundraisers" replace />} />
        <Route path="comments" element={<Navigate to="/moderation/comments" replace />} />
        <Route path="kyc" element={<Navigate to="/verifications/identity" replace />} />
        <Route path="contact" element={<Navigate to="/messages" replace />} />
        <Route path="moderation" element={<Navigate to="/moderation/fundraisers" replace />} />
        <Route
          path="verifications"
          element={<Navigate to="/verifications/fundraisers" replace />}
        />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
