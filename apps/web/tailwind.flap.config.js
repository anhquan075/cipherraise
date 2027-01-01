import { fileURLToPath } from "node:url";

const at = (path) => fileURLToPath(new URL(path, import.meta.url));

/** Flap's theme, from its template, with every rule kept inside `.flap-kit`. */
export default {
  important: ".flap-kit",
  corePlugins: { preflight: false, container: false },
  content: [at("../../flap-ui/cipherraise-dividends/Component.tsx"), at("./src/lib/flap-ui.tsx"), at("./node_modules/@flapsdk/vault-runtime/*.js")],
  theme: {
    extend: {
      colors: {
        border: "hsl(var(--border))", input: "hsl(var(--input))", ring: "hsl(var(--ring))",
        background: "hsl(var(--background))", foreground: "hsl(var(--foreground))",
        primary: { DEFAULT: "hsl(var(--primary))", foreground: "hsl(var(--primary-foreground))" },
        muted: { DEFAULT: "hsl(var(--muted))", foreground: "hsl(var(--muted-foreground))" },
        card: { DEFAULT: "hsl(var(--card))", foreground: "hsl(var(--card-foreground))" },
        destructive: { DEFAULT: "hsl(var(--destructive))", foreground: "hsl(var(--destructive-foreground))" },
      },
      borderRadius: { lg: "8px", md: "6px", sm: "4px" },
      boxShadow: { panel: "0 20px 60px rgba(0, 0, 0, 0.32)" },
    },
  },
};
