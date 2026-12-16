import React from "react";
import ReactDOM from "react-dom/client";
import { Auth0Provider } from "@auth0/auth0-react";
import BuilderApp from "./BuilderApp";
import { AUTH0_AUDIENCE } from "../config";
import "@fontsource-variable/space-grotesk";
import "../index.css";
import "./builder.css";

// Auth0 is here for the preview, which reuses the player (and its menu).
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <Auth0Provider
      domain="dev-wzadxrbi8nvn8iuk.us.auth0.com"
      clientId="Dk9lHROKspMALCwC2yQuXq6ghQLoJxyQ"
      authorizationParams={{
        audience: AUTH0_AUDIENCE,
        redirect_uri: window.location.origin,
      }}
    >
      <BuilderApp />
    </Auth0Provider>
  </React.StrictMode>,
);
