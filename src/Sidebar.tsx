import { IconX } from "@tabler/icons-react";
import { useAuth0 } from "@auth0/auth0-react";
import classnames from "classnames";
import brandGit from "@tabler/icons/outline/brand-git.svg?url";
import gamepad from "@tabler/icons/outline/device-gamepad-2.svg?url";
import loginIcon from "@tabler/icons/outline/login.svg?url";
import logoutIcon from "@tabler/icons/outline/logout.svg?url";
import pencil from "@tabler/icons/outline/pencil.svg?url";
import MaskIcon from "./MaskIcon";

type Props = {
  isSidebarOpen: boolean;
  handleClose: () => void;
};

export default function Sidebar({ isSidebarOpen, handleClose }: Props) {
  const { user, isAuthenticated, isLoading, loginWithRedirect, logout } =
    useAuth0();

  return (
    // inert while closed, so its off-screen links can't be tabbed to.
    <div
      className={classnames({ sidebar: true, open: isSidebarOpen })}
      inert={!isSidebarOpen}
    >
      <div className="sidebar-header">
        <h2 className="sidebar-title">
          Xword{"\u00a0"}
          <span>SG</span>
        </h2>
        <button
          type="button"
          className="plain-button sidebar-close"
          aria-label="Close menu"
          onClick={handleClose}
        >
          <IconX size={28} />
        </button>
      </div>
      {!isLoading && isAuthenticated && user != null && (
        <div className="sidebar-profile">
          <img src={user.picture} alt={user.name} width={68} height={68} />
          <h3>Logged in as {user.name}</h3>
        </div>
      )}
      {!isAuthenticated && !isLoading && (
        <button
          type="button"
          className="plain-button sidebar-item"
          onClick={() => loginWithRedirect()}
        >
          <span className="sidebar-icon blue">
            <MaskIcon src={loginIcon} size={26} />
          </span>
          <span className="sidebar-label">Login</span>
        </button>
      )}
      {isAuthenticated && !isLoading && (
        <button
          type="button"
          className="plain-button sidebar-item"
          onClick={() =>
            logout({ logoutParams: { returnTo: window.location.origin } })
          }
        >
          <span className="sidebar-icon blue">
            <MaskIcon src={logoutIcon} size={26} />
          </span>
          <span className="sidebar-label">Logout</span>
        </button>
      )}
      <a className="sidebar-item" href="/builder/">
        <span className="sidebar-icon yellow">
          <MaskIcon src={pencil} size={26} />
        </span>
        <span className="sidebar-label">Make a crossword</span>
      </a>
      <a className="sidebar-item" href="https://jeremyy.dev">
        <span className="sidebar-icon red">
          <MaskIcon src={gamepad} size={26} />
        </span>
        <span className="sidebar-label">More games</span>
      </a>
      <a
        className="sidebar-item"
        href="https://www.github.com/jeremyyap/xword-sg"
      >
        <span className="sidebar-icon black">
          <MaskIcon src={brandGit} size={26} />
        </span>
        <span className="sidebar-label">Source code</span>
      </a>
      <div className="sidebar-blocks" aria-hidden="true">
        <div />
        <div />
        <div className="blue" />
        <div />
        <div />
        <div className="yellow" />
        <div className="black" />
        <div className="red" />
      </div>
    </div>
  );
}
