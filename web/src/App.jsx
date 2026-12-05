import { Navigate, Routes, Route, useParams } from 'react-router-dom';
import Layout from './components/Layout';
import HomePage from './pages/HomePage';
import FundraiserPage from './pages/FundraiserPage';
import CreateFundraiserPage from './pages/CreateFundraiserPage';
import EditFundraiserPage from './pages/EditFundraiserPage';
import DonatePage from './pages/DonatePage';
import DonateBrowsePage from './pages/DonateBrowsePage';
import SearchPage from './pages/SearchPage';
import SignInPage from './pages/SignInPage';
import SignUpPage from './pages/SignUpPage';
import KycPage from './pages/KycPage';
import DashboardPage from './pages/DashboardPage';
import HowItWorksPage from './pages/HowItWorksPage';
import AboutPage from './pages/AboutPage';
import ProfilePage from './pages/ProfilePage';
import PublicProfilePage from './pages/PublicProfilePage';
import MessagesPage from './pages/MessagesPage';
import SettingsPage from './pages/SettingsPage';
import MyFundraisersPage from './pages/MyFundraisersPage';
import MyDonationsPage from './pages/MyDonationsPage';
import TermsPage from './pages/TermsPage';
import ContactPage from './pages/ContactPage';

function LegacyFundraiserRedirect() {
  const { slug } = useParams();
  return <Navigate to={`/fundraisers/${slug}`} replace />;
}

function LegacyFundraiserManageRedirect() {
  const { slug } = useParams();
  return <Navigate to={`/fundraisers/${slug}/manage`} replace />;
}

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/search" element={<SearchPage />} />
        <Route path="/discover" element={<Navigate to="/donate" replace />} />
        <Route path="/how-it-works" element={<HowItWorksPage />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/terms" element={<TermsPage />} />
        <Route path="/contact" element={<ContactPage />} />
        <Route path="/fundraisers/:slug" element={<FundraiserPage />} />
        <Route path="/fundraisers/:slug/manage" element={<EditFundraiserPage />} />
        <Route path="/campaigns/:slug" element={<LegacyFundraiserRedirect />} />
        <Route path="/campaigns/:slug/manage" element={<LegacyFundraiserManageRedirect />} />
        <Route path="/donate" element={<DonateBrowsePage />} />
        <Route path="/donate/:slug" element={<DonatePage />} />
        <Route path="/start" element={<CreateFundraiserPage />} />
        <Route path="/signin" element={<SignInPage />} />
        <Route path="/signup" element={<SignUpPage />} />
        <Route path="/kyc" element={<KycPage />} />
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/activity" element={<Navigate to="/dashboard" replace />} />
        <Route path="/my-fundraisers" element={<MyFundraisersPage />} />
        <Route path="/my-donations" element={<MyDonationsPage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/profile/:userId" element={<PublicProfilePage />} />
        <Route path="/messages" element={<MessagesPage />} />
        <Route path="/settings" element={<SettingsPage />} />
      </Route>
    </Routes>
  );
}
