import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Layout } from "./components/Layout";
import { Home } from "./pages/Home";
import { Sandbox } from "./pages/Sandbox";
import { Create } from "./pages/Create";
import { Raise } from "./pages/Raise";
import { Wallet } from "./pages/Wallet";
import { Visible } from "./pages/Visible";
import { Proof } from "./pages/Proof";
import { Auditor } from "./pages/Auditor";

export function App() {
  return (
    <BrowserRouter>
      <Layout>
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
      </Layout>
    </BrowserRouter>
  );
}
