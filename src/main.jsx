import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles/global.css";

// Apply the web fonts preloaded in index.html (kept out of HTML so no inline script is needed).
const fontCss = document.getElementById("font-css");
if (fontCss) fontCss.rel = "stylesheet";

createRoot(document.getElementById("root")).render(<App />);
