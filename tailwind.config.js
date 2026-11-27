/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        obsidian: "#09090b",
        surface: "#111115",
        card: "#16161c",
        accent: {
          DEFAULT: "#e11d48",
          hover: "#f43f5e",
          soft: "rgba(225, 29, 72, 0.14)",
        },
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "sans-serif"],
      },
    },
  },
  plugins: [],
};
