/** @type {import('tailwindcss').Config} */
export default {
  // Tell Tailwind where to scan for class names
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      // RAGShield brand palette: navy, white, slate, teal
      colors: {
        navy: {
          50: "#eef2ff",
          100: "#e0e7ff",
          700: "#1e3a5f",
          800: "#162a46",
          900: "#0f172a",
        },
        teal: {
          400: "#2dd4bf",
          500: "#14b8a6",
          600: "#0d9488",
          700: "#0f766e",
        },
      },
      fontFamily: {
        sans: ["Inter", "ui-sans-serif", "system-ui", "sans-serif"],
      },
    },
  },
  plugins: [],
};
