import { Component, useEffect, useState, type ReactNode } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { Layout } from "./components/Layout";
import { pages } from "./pages";

// Paint as soon as the module arrives, without Suspense's fallback delay.
function Page({ name }: { name: keyof typeof pages }) {
  const page = pages[name];
  const [Screen, setScreen] = useState(() => page.component);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (Screen) return;
    let active = true;
    page.load().then(
      result => { if (active) setScreen(() => result); },
      () => { if (active) setFailed(true); },
    );
    return () => { active = false; };
  }, [page, Screen]);
  if (failed) throw new Error("Could not load page");
  return Screen ? <Screen /> : <div className="page-loader" role="status">Loading page</div>;
}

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
      <Routes>
        <Route path="/" element={<Page name="" />} />
        <Route path="/sandbox" element={<Page name="sandbox" />} />
        <Route path="/create" element={<Page name="create" />} />
        <Route path="/guest" element={<Page name="guest" />} />
        <Route path="/team" element={<Page name="team" />} />
        <Route path="/raise/:address" element={<Page name="raise" />} />
        <Route path="/auditor/:address?" element={<Page name="auditor" />} />
        <Route path="/shared/:address/:owner" element={<Page name="shared" />} />
        <Route path="/wallet" element={<Page name="wallet" />} />
        <Route path="/visible" element={<Page name="visible" />} />
        <Route path="/proof" element={<Page name="proof" />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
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
