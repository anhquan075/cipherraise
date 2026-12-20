import { Component, lazy, Suspense, type ReactNode } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { Layout } from "./components/Layout";

const Home = lazy(() => import("./pages/Home").then(({ Home }) => ({ default: Home })));
const Sandbox = lazy(() => import("./pages/Sandbox").then(({ Sandbox }) => ({ default: Sandbox })));
const Create = lazy(() => import("./pages/Create").then(({ Create }) => ({ default: Create })));
const Raise = lazy(() => import("./pages/Raise").then(({ Raise }) => ({ default: Raise })));
const Wallet = lazy(() => import("./pages/Wallet").then(({ Wallet }) => ({ default: Wallet })));
const Visible = lazy(() => import("./pages/Visible").then(({ Visible }) => ({ default: Visible })));
const Proof = lazy(() => import("./pages/Proof").then(({ Proof }) => ({ default: Proof })));
const Auditor = lazy(() => import("./pages/Auditor").then(({ Auditor }) => ({ default: Auditor })));

class PageBoundary extends Component<{ children: ReactNode }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="container section-pad-tight stack-md">
        <h1>This page couldn’t load</h1>
        <a href={window.location.href} className="accent-link">Reload page</a>
      </div>
    );
  }
}

function Pages() {
  const { pathname } = useLocation();
  return (
    <PageBoundary key={pathname}>
      <Suspense fallback={<p className="container section-pad-tight" role="status">Loading page…</p>}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/sandbox" element={<Sandbox />} />
          <Route path="/create" element={<Create />} />
          <Route path="/raise/:address" element={<Raise />} />
          <Route path="/auditor" element={<Auditor />} />
          <Route path="/auditor/:address" element={<Auditor />} />
          <Route path="/wallet" element={<Wallet />} />
          <Route path="/visible" element={<Visible />} />
          <Route path="/proof" element={<Proof />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </PageBoundary>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <Layout><Pages /></Layout>
    </BrowserRouter>
  );
}
