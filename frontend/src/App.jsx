import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider } from "./context/AuthContext";
import { WalletProvider } from "./context/WalletContext";
import ProtectedRoute from "./components/layout/ProtectedRoute";
import PortalLayout from "./components/layout/PortalLayout";
import LandingPage from "./pages/LandingPage";
import LoginPage from "./pages/LoginPage";
import RegisterPage from "./pages/RegisterPage";
import CitizenDashboard from "./pages/citizen/CitizenDashboard";
import SubmitComplaintPage from "./pages/citizen/SubmitComplaintPage";
import CitizenTrackingPage from "./pages/citizen/CitizenTrackingPage";
import OfficerDashboard from "./pages/officer/OfficerDashboard";
import OfficerComplaintsPage from "./pages/officer/OfficerComplaintsPage";
import OfficerRegisterFirPage from "./pages/officer/OfficerRegisterFirPage";
import OfficerFirsPage from "./pages/officer/OfficerFirsPage";
import OfficerFirDetailPage from "./pages/officer/OfficerFirDetailPage";
import AdminDashboard from "./pages/admin/AdminDashboard";
import AdminOfficersPage from "./pages/admin/AdminOfficersPage";
import AdminUsersPage from "./pages/admin/AdminUsersPage";

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />

      {/* Citizen Routes */}
      <Route element={<ProtectedRoute allowedRoles={["CITIZEN"]} />}>
        <Route element={<PortalLayout title="Citizen Portal" />}>
          <Route path="/citizen" element={<CitizenDashboard />} />
          <Route
            path="/citizen/submit-complaint"
            element={<SubmitComplaintPage />}
          />
          <Route path="/citizen/tracking" element={<CitizenTrackingPage />} />
        </Route>
      </Route>

      {/* Police Officer Routes */}
      <Route element={<ProtectedRoute allowedRoles={["POLICE_OFFICER"]} />}>
        <Route element={<PortalLayout title="Police Officer Portal" />}>
          <Route path="/officer" element={<OfficerDashboard />} />
          <Route
            path="/officer/complaints"
            element={<OfficerComplaintsPage />}
          />
          <Route
            path="/officer/register-fir"
            element={<OfficerRegisterFirPage />}
          />
          <Route path="/officer/firs" element={<OfficerFirsPage />} />
          <Route
            path="/officer/firs/:firId"
            element={<OfficerFirDetailPage />}
          />
        </Route>
      </Route>

      {/* Admin Routes */}
      <Route element={<ProtectedRoute allowedRoles={["ADMIN"]} />}>
        <Route element={<PortalLayout title="Administrator Portal" />}>
          <Route path="/admin" element={<AdminDashboard />} />
          <Route path="/admin/officers" element={<AdminOfficersPage />} />
          <Route path="/admin/users" element={<AdminUsersPage />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <WalletProvider>
          <AppRoutes />
        </WalletProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
