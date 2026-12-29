import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        palette: {
          navy: "#071b2b",       // rgb(7, 27, 43)
          "navy-light": "#0d2d47",
          teal: "#167d8d",       // rgb(22, 125, 141)
          "teal-hover": "#126471",
          "teal-light": "#e3f4f6",
          aqua: "#b9e4e8",       // rgb(185, 228, 232)
          "aqua-tint": "#f2f9fa",
          platinum: "#eeeeee",   // rgb(238, 238, 238)
          "platinum-dark": "#e0e0e0",
          canvas: "#f5f7f8",
          line: "#d4dfe2",
          muted: "#54666f",     // 5.9:1 on white
        },
      },
    },
  },
  plugins: [],
};
export default config;
