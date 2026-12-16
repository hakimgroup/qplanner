// App.tsx
import "@mantine/core/styles.css";
import "@mantine/dates/styles.css";
import "@mantine/dropzone/styles.css";
import "./styles/app.scss";
import { Route, Routes, useLocation, Navigate } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Suspense, useMemo } from "react";
import Login from "@/pages/auth/Login";
import { AppRoutes } from "./shared/shared.models";
import Nav from "./components/nav/Nav";
import Dashboard from "./pages/dashboard/Dashboard";
import AppProvider from "./shared/AppProvider";
import { AllCommunityModule, ModuleRegistry } from "ag-grid-community";
import { RequireAuth, RequireSignedIn } from "./shared/RequireAuth";
import { PracticeProvider } from "./shared/PracticeProvider";
import { PracticesOfInterestProvider } from "./shared/PracticesOfInterestProvider";
import Faqs from "./pages/faqs/Faqs";
import AdminLayout from "./pages/admin/AdminLayout";
import Plans from "./pages/admin/adminPages/plans/Plans";
import PeopleAccess from "./pages/admin/adminPages/people/PeopleAccess";
import RequireAdmin from "./shared/RequireAdmin";
import AdminCampaigns from "./pages/admin/adminPages/campaigns/AdminCampaigns";
import { TierProvider } from "./shared/TierProvider";
import NotificationsCenter from "./pages/notificationsCenter/NotificationsCenter";
import ConversationsCenter from "./pages/conversationsCenter/ConversationsCenter";
import AdminNotifications from "./pages/admin/adminPages/notifications/AdminNotifications";
import Practices from "./pages/admin/adminPages/practices/Practices";
import Settings from "./pages/admin/adminPages/settings/Settings";
import GodMode from "./pages/admin/adminPages/godMode/GodMode";
import SendEmail from "./pages/admin/adminPages/sendEmail/SendEmail";
import EmailHealth from "./pages/admin/adminPages/emailHealth/EmailHealth";
import UberallHealth from "./pages/admin/adminPages/uberallHealth/UberallHealth";
import PracticesOfInterest from "./pages/admin/adminPages/practicesOfInterest/PracticesOfInterest";
import RequireSuperAdmin from "./shared/RequireSuperAdmin";
import CommentDrawerProvider from "./components/comments/CommentDeepLinkDrawer";
import LandingIndex from "./pages/landing/LandingIndex";
import LandingPageRoute from "./pages/landing/LandingPageRoute";
import StagingBanner from "./components/stagingBanner/StagingBanner";
import BugReports from "./pages/admin/adminPages/bugReports/BugReports";
import PaidSocialProvider, { PaidSocialBoundary } from "./paidSocial/PaidSocialProvider";
import PaidSocialAdmin from "./pages/admin/adminPages/paidSocial/PaidSocialAdmin";
import NotificationOpenProvider from "./pages/notificationsCenter/NotificationOpenProvider";

ModuleRegistry.registerModules([AllCommunityModule]);
const queryClient = new QueryClient({
  defaultOptions: { queries: { refetchOnWindowFocus: false } },
});

export default function App() {
  const { pathname } = useLocation();

  const publicPages = useMemo(
    () => [
      { path: AppRoutes.Home, element: <Login /> },
      { path: AppRoutes.Login, element: <Login /> },
    ],
    []
  );

  const privatePages = useMemo(
    () => [
      {
        path: AppRoutes.Dashboard,
        element: <Dashboard />,
      },
      {
        path: AppRoutes.NotificationsCenter,
        element: <NotificationsCenter />,
      },
      {
        path: AppRoutes.Conversations,
        element: <ConversationsCenter />,
      },
      { path: AppRoutes.FAQs, element: <Faqs /> },
      { path: AppRoutes.Landing, element: <LandingIndex /> },
      // Individual campaign pages are shareable across the Hakim tenant, so they
      // carry the lighter gate. The /landing index above keeps the planner gate:
      // it shows the Nav, which a viewer with no planner access cannot use.
      // See shared/landingAccess.ts.
      {
        path: `${AppRoutes.Landing}/:slug`,
        element: <LandingPageRoute />,
        guard: "signed-in" as const,
      },
    ],
    []
  );

  const isPublicPath = [AppRoutes.Home, AppRoutes.Login].includes(
    pathname as AppRoutes
  );

  // Individual landing pages render full-canvas without the planner Nav.
  // The /landing index itself keeps the Nav so super_admins can navigate around.
  const isStandaloneLandingPage = /^\/landing\/[^/]+/.test(pathname);

  return (
    <Suspense fallback={null}>
      <QueryClientProvider client={queryClient}>
        <TierProvider>
          <PracticeProvider>
            <PracticesOfInterestProvider>
              <AppProvider>
              <CommentDrawerProvider>
              <PaidSocialProvider>
              <NotificationOpenProvider>
              <div className="app">
                <StagingBanner />
                {!isPublicPath && !isStandaloneLandingPage && <Nav />}
                <main>
                  <Routes>
                    {/* Public */}
                    {publicPages.map((pg) => (
                      <Route
                        key={pg.path}
                        path={pg.path}
                        element={pg.element}
                      />
                    ))}

                    {/* Private (simple) */}
                    {privatePages.map((pg) => (
                      <Route
                        key={pg.path}
                        path={pg.path}
                        element={
                          "guard" in pg && pg.guard === "signed-in" ? (
                            <RequireSignedIn>{pg.element}</RequireSignedIn>
                          ) : (
                            <RequireAuth>{pg.element}</RequireAuth>
                          )
                        }
                      />
                    ))}

                    {/* Admin (nested) — NOTE the /* */}
                    <Route
                      path={`${AppRoutes.Admin}/*`} // => "/admin/*"
                      element={
                        <RequireAuth>
                          <RequireAdmin>
                            <AdminLayout />
                          </RequireAdmin>
                        </RequireAuth>
                      }
                    >
                      <Route index element={<Plans />} />{" "}
                      <Route path={AppRoutes.Plans} element={<Plans />} />
                      <Route
                        path={AppRoutes.Campaigns}
                        element={<AdminCampaigns />}
                      />
                      <Route path={AppRoutes.Bespoke} element={<Plans />} />
                      <Route
                        path={AppRoutes.Practices}
                        element={<Practices />}
                      />
                      <Route
                        path={AppRoutes.PeopleAccess}
                        element={<PeopleAccess />}
                      />
                      <Route
                        path={AppRoutes.Notifications}
                        element={<AdminNotifications />}
                      />
                      <Route
                        path={AppRoutes.Settings}
                        element={<Settings />}
                      />
                      <Route
                        path={AppRoutes.BugReports}
                        element={<BugReports />}
                      />
                      {/* Any admin: access checks and results. The page gates its own Settings tab. */}
                      <Route
                        path={AppRoutes.PaidSocial}
                        element={
                          <PaidSocialBoundary>
                            <PaidSocialAdmin />
                          </PaidSocialBoundary>
                        }
                      />
                      <Route
                        path={AppRoutes.GodMode}
                        element={
                          <RequireSuperAdmin>
                            <GodMode />
                          </RequireSuperAdmin>
                        }
                      />
                      <Route
                        path={AppRoutes.SendEmail}
                        element={
                          <RequireSuperAdmin>
                            <SendEmail />
                          </RequireSuperAdmin>
                        }
                      />
                      <Route
                        path={AppRoutes.EmailHealth}
                        element={
                          <RequireSuperAdmin>
                            <EmailHealth />
                          </RequireSuperAdmin>
                        }
                      />
                      <Route
                        path={AppRoutes.UberallHealth}
                        element={
                          <RequireSuperAdmin>
                            <UberallHealth />
                          </RequireSuperAdmin>
                        }
                      />
                      <Route
                        path={AppRoutes.PracticesOfInterest}
                        element={
                          <RequireSuperAdmin>
                            <PracticesOfInterest />
                          </RequireSuperAdmin>
                        }
                      />
                    </Route>

                    {/* Fallback */}
                    <Route
                      path="*"
                      element={<Navigate to={AppRoutes.Login} replace />}
                    />
                  </Routes>
                </main>
              </div>
              </NotificationOpenProvider>
              </PaidSocialProvider>
              </CommentDrawerProvider>
              </AppProvider>
            </PracticesOfInterestProvider>
          </PracticeProvider>
        </TierProvider>
      </QueryClientProvider>
    </Suspense>
  );
}
