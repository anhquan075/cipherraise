import { Component, useEffect, useState, type ReactNode } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { Layout } from "./components/Layout";
import { getRpcMode } from "./lib/nym-transport";
import { preloadZamaSdk } from "./lib/zama";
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
        <Route path="/judges" element={<Page name="judges" />} />
        <Route path="/openfour-preview" element={<Page name="openfour-preview" />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </PageBoundary>
  );
}

export function App() {
  useEffect(() => {
    if (getRpcMode() === "nym") return;
    const warm = () => {
      if (getRpcMode() === "nym") return;
      void preloadZamaSdk();
    };
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === "function") {
      const id = w.requestIdleCallback(warm, { timeout: 3000 });
      return () => w.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(warm, 1500);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <BrowserRouter>
      <Layout><Pages /></Layout>
    </BrowserRouter>
  );
}
