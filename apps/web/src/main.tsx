import "./styles/app.css";
import { preloadPage } from "./pages";

// Fetch the entry page alongside React and the wallet provider.
void import("./bootstrap").catch(() => {
  const loader = document.querySelector(".page-loader");
  if (!loader) return;
  const retry = document.createElement("a");
  retry.href = window.location.href;
  retry.textContent = "Reload page";
  loader.replaceChildren("Could not start CipherRaise.", retry);
});
preloadPage(window.location.pathname);
