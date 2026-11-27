/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        obsidian: "#0a0b0f",
        surface: "#12141c",
        card: "#171a24",
        accent: {
          DEFAULT: "#7c3aed",
          hover: "#8b5cf6",
          soft: "rgba(124, 58, 237, 0.16)",
        },
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "sans-serif"],
      },
    },
  },
  plugins: [],
};
