import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: ["class", '[data-theme="dark"]'],
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Deep charcoal base
        hive: {
          950: "#0d0b07",
          900: "#15120b",
          850: "#1c1810",
          800: "#231e14",
          700: "#322a1b",
          600: "#4a3f28",
          500: "#6b5c3c",
          400: "#9a8757",
        },
        // Amber accent
        amber: {
          DEFAULT: "#f5a623",
          50: "#fef7e8",
          100: "#fdecc4",
          200: "#fbd784",
          300: "#f9c23c",
          400: "#f5a623",
          500: "#e08c0a",
          600: "#b86f07",
          700: "#8a520a",
        },
        // Single secondary accent (honey-tinged teal for contrast / "good" states)
        accent: {
          DEFAULT: "#4fd1c5",
          dim: "#2c7a74",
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
