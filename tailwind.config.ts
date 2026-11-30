import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: ["class", '[data-theme="dark"]'],
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Deep slate / near-black base
        slate: {
          950: "#090b11",
          900: "#0c0f18",
          850: "#121724",
          800: "#161c2b",
          700: "#1f2635",
          600: "#2d3850",
          500: "#58637a",
          400: "#8290a6",
        },
        // Cool blue accent
        brand: {
          DEFAULT: "#3b82f6",
          50: "#eff6ff",
          100: "#dbe8fe",
          200: "#bfd7fe",
          300: "#93b8fd",
          400: "#6aa6ff",
          500: "#5296ff",
          600: "#2563eb",
          700: "#1d4ed8",
        },
        // Secondary accent (teal for "good" states)
        accent: {
          DEFAULT: "#2dd4bf",
          dim: "#0d9488",
        },
      },
      fontFamily: {
        sans: ["var(--font-sans)", "ui-sans-serif", "system-ui", "sans-serif"],
        mono: ["ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
      fontFeatureSettings: {
        tnum: '"tnum" 1, "cv01" 1',
      },
    },
  },
  plugins: [],
};

export default config;
