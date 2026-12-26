import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource/caprasimo";
import "@fontsource-variable/figtree";
import "../src/cryptic/cryptic.css";
import Player from "../src/cryptic/Player";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <Player />
  </React.StrictMode>,
);
