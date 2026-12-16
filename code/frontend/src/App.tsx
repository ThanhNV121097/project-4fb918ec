import { lazy, Suspense, useEffect, type ReactNode } from "react";
import { Navigate, Outlet, Route, Routes, useLocation } from "react-router-dom";
import AdminLoading from "./components/AdminLoading";
import ContactDock from "./components/ContactDock";
import OwnerRefused from "./components/OwnerRefused";
import { Motion } from "./motion";
import RequireRole from "./components/RequireRole";
import SiteFooter from "./components/SiteFooter";
import SiteHeader from "./components/SiteHeader";
import { useSession, useSessionReady } from "./lib/session";
import About from "./pages/About";
import Account from "./pages/Account";
import Book from "./pages/Book";
import Booking from "./pages/Booking";
import Contact from "./pages/Contact";
import Gallery from "./pages/Gallery";
import Home from "./pages/Home";
import NotFound from "./pages/NotFound";
import PolicyCancellation from "./pages/PolicyCancellation";
import PolicyPrivacy from "./pages/PolicyPrivacy";
import PolicyTerms from "./pages/PolicyTerms";
import Pricing from "./pages/Pricing";
import Register from "./pages/Register";
import Schedule from "./pages/Schedule";
import SignIn from "./pages/SignIn";
import Treatment from "./pages/Treatment";
import Treatments from "./pages/Treatments";

// The management area is a file of its own, fetched when the owner opens it:
// imported here, every guest downloaded it before the first screen drew.
const AdminBookings = lazy(() => import("./pages/AdminBookings"));
const AdminCategories = lazy(() => import("./pages/AdminCategories"));
const AdminFaqs = lazy(() => import("./pages/AdminFaqs"));
const AdminGallery = lazy(() => import("./pages/AdminGallery"));
const AdminOverview = lazy(() => import("./pages/AdminOverview"));
const AdminPlans = lazy(() => import("./pages/AdminPlans"));
const AdminReviews = lazy(() => import("./pages/AdminReviews"));
const AdminSettings = lazy(() => import("./pages/AdminSettings"));
const AdminSignIn = lazy(() => import("./pages/AdminSignIn"));
const AdminTherapists = lazy(() => import("./pages/AdminTherapists"));
const AdminTreatment = lazy(() => import("./pages/AdminTreatment"));
const AdminTreatments = lazy(() => import("./pages/AdminTreatments"));

/**
 * Two sites in one address: the spa a guest visits, and the side the owner
 * runs it from.
 *
 * They do not share a shell. A guest's page sits between the header and the
 * footer, inside the page's measure; a management page sits in
 * <DashboardLayout>, which each of them brings with it. So the guest's routes
 * are children of one layout route and the management routes are not.
 *
 * The home page's header carries THE NAME ACROSS THE WHOLE PAGE; every other
 * page keeps the thin row and leaves the name to the footer.
 */
function Shell({ children }: { children?: ReactNode }) {
  const home = useLocation().pathname === "/";
  return (
    <div className="min-h-screen overflow-x-clip bg-ground font-body text-ink">
      {/* The motion the owner chose, on every page (src/motion). */}
      <Motion />
      <SiteHeader wordmark={home} />
      <main className="mx-auto max-w-page px-[var(--gutter)]">{children ?? <Outlet />}</main>
      <SiteFooter band={home} />
      <ContactDock />
    </div>
  );
}

/**
 * The owner's door. Signed out, a visitor is sent to sign in; signed in as a
 * guest, to the notice that this side is for the owner and the admins.
 * Through the scaffold's own session (src/lib/session.ts) and nothing else.
 * The refusal is a whole screen in the guest's own shell, never the owner's
 * page, which is not drawn for anybody without the admin role.
 */
function OwnerOnly({ children }: { children: ReactNode }) {
  const session = useSession();
  const ready = useSessionReady();
  // Fetched while the owner works, so signing out lands on a drawn sign-in, not a blank screen.
  useEffect(() => {
    void import("./pages/AdminSignIn");
  }, []);
  // The server has not said yet who this is: a reload must not send the owner to the door.
  if (!ready) return <AdminLoading />;
  if (!session) return <Navigate to="/admin/sign-in" replace />;
  return <RequireRole roles={["admin"]} fallback={<Shell><OwnerRefused /></Shell>}>{children}</RequireRole>;
}

/**
 * While a lazy page's file is on its way: a management page draws the
 * dashboard's shell, so the owner never sees a blank screen; the owner's door
 * and the guest pages hold their own ground.
 */
function RouteFallback() {
  const { pathname } = useLocation();
  const working = pathname.startsWith("/admin") && pathname !== "/admin/sign-in";
  return working ? <AdminLoading /> : null;
}

export default function App() {
  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route element={<Shell />}>
          <Route path="/" element={<Home />} />
          <Route path="/treatments" element={<Treatments />} />
          <Route path="/treatments/:id" element={<Treatment />} />
          <Route path="/book" element={<Book />} />
          <Route path="/booking/:id" element={<Booking />} />
          <Route path="/account" element={<Account />} />
          <Route path="/sign-in" element={<SignIn />} />
          <Route path="/register" element={<Register />} />
          <Route path="/pricing" element={<Pricing />} />
          <Route path="/schedule" element={<Schedule />} />
          <Route path="/about" element={<About />} />
          <Route path="/gallery" element={<Gallery />} />
          <Route path="/contact" element={<Contact />} />
          <Route path="/policies/cancellation" element={<PolicyCancellation />} />
          <Route path="/policies/privacy" element={<PolicyPrivacy />} />
          <Route path="/policies/terms" element={<PolicyTerms />} />
          <Route path="*" element={<NotFound />} />
        </Route>
        <Route path="/admin/sign-in" element={<AdminSignIn />} />
        <Route path="/admin" element={<OwnerOnly><AdminOverview /></OwnerOnly>} />
        <Route path="/admin/bookings" element={<OwnerOnly><AdminBookings /></OwnerOnly>} />
        <Route path="/admin/treatments" element={<OwnerOnly><AdminTreatments /></OwnerOnly>} />
        <Route path="/admin/treatments/:id" element={<OwnerOnly><AdminTreatment /></OwnerOnly>} />
        <Route path="/admin/categories" element={<OwnerOnly><AdminCategories /></OwnerOnly>} />
        <Route path="/admin/therapists" element={<OwnerOnly><AdminTherapists /></OwnerOnly>} />
        <Route path="/admin/plans" element={<OwnerOnly><AdminPlans /></OwnerOnly>} />
        <Route path="/admin/reviews" element={<OwnerOnly><AdminReviews /></OwnerOnly>} />
        <Route path="/admin/gallery" element={<OwnerOnly><AdminGallery /></OwnerOnly>} />
        <Route path="/admin/faqs" element={<OwnerOnly><AdminFaqs /></OwnerOnly>} />
        <Route path="/admin/settings" element={<OwnerOnly><AdminSettings /></OwnerOnly>} />
      </Routes>
    </Suspense>
  );
}
