import { lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { Toaster } from "react-hot-toast";
import Login from "./pages/Login";
import Register from "./pages/Register";
import Dashboard from "./pages/Dashboard";
import Profile from "./pages/Profile";
import Resume from "./pages/Resume";
import SkillGap from "./pages/SkillGap";
import Roadmap from "./pages/Roadmap";
import Recommendations from "./pages/Recommendations";
import Analytics from "./pages/Analytics";
import Settings from "./pages/Settings";
import Landing from "./pages/Landing";
import About from "./pages/About";
import Contact from "./pages/Contact";
import ProtectedRoute from "./components/ProtectedRoute";
import Layout from "./components/Layout";

const ApplyOpening = lazy(() => import("./components/opportunities/ApplyOpening"));
const MockInterview = lazy(() => import("./pages/MockInterview"));
const ForgeAI = lazy(() => import("./pages/ForgeAI"));
const Opportunities = lazy(() => import("./pages/Opportunities"));

const ProtectedLayout = ({ children }) => (
  <ProtectedRoute>
    <Layout>{children}</Layout>
  </ProtectedRoute>
);

function App() {
  return (
    <BrowserRouter>
      <Toaster position="top-center" reverseOrder={false} />
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/about" element={<About />} />
        <Route path="/contact" element={<Contact />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/dashboard" element={<ProtectedLayout><Dashboard /></ProtectedLayout>} />
        <Route path="/profile" element={<ProtectedLayout><Profile /></ProtectedLayout>} />
        <Route path="/resume" element={<ProtectedLayout><Resume /></ProtectedLayout>} />
        <Route path="/opportunities/apply/:board/:id" element={<ProtectedLayout><Suspense fallback={<p role="status">Checking opening…</p>}><ApplyOpening /></Suspense></ProtectedLayout>} />
        <Route path="/opportunities" element={<ProtectedLayout><Suspense fallback={<p role="status">Loading opportunities…</p>}><Opportunities /></Suspense></ProtectedLayout>} />
        <Route path="/forgeai" element={<ProtectedLayout><Suspense fallback={<p role="status">Opening ForgeAI…</p>}><ForgeAI /></Suspense></ProtectedLayout>} />
        <Route path="/skill-gap" element={<ProtectedLayout><SkillGap /></ProtectedLayout>} />
        <Route path="/roadmap" element={<ProtectedLayout><Roadmap /></ProtectedLayout>} />
        <Route path="/recommendations" element={<ProtectedLayout><Recommendations /></ProtectedLayout>} />
        <Route path="/interview" element={<ProtectedLayout><Suspense fallback={<p role="status">Opening interview workspace…</p>}><MockInterview /></Suspense></ProtectedLayout>} />
        <Route path="/analytics" element={<ProtectedLayout><Analytics /></ProtectedLayout>} />
        <Route path="/settings" element={<ProtectedLayout><Settings /></ProtectedLayout>} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;