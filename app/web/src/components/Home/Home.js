import React from "react";
import { Link } from "react-router-dom";

const tiers = [
  {
    icon: "web",
    label: "Web tier",
    title: "React",
    description: "Renders the transaction workspace and calls the backend API.",
  },
  {
    icon: "api",
    label: "Application tier",
    title: "Node.js & Express",
    description: "Validates inputs and handles requests to create, read, update, and delete records.",
  },
  {
    icon: "data",
    label: "Database tier",
    title: "MySQL",
    description: "Stores transaction amounts and descriptions so records persist between visits.",
  },
];

function Home() {
  return (
    <div className="overview-page">
      <section className="overview-hero" aria-labelledby="overview-title">
        <div className="hero-copy">
          <h1 id="overview-title">AWS 3-tier web app demo</h1>
          <p>See how a transaction travels from the browser to the API and into the database.</p>
          <Link className="app-button hero-button" to="/db">
            Open transactions
          </Link>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="hero-orbit" />
          <div className="hero-plate plate-bottom" />
          <div className="hero-plate plate-middle" />
          <div className="hero-plate plate-top">
            <span className="plate-core" />
          </div>
        </div>
      </section>

      <section className="architecture" aria-labelledby="architecture-title">
        <h2 id="architecture-title">Application architecture</h2>
        <div className="architecture-grid">
          {tiers.map(({ icon, label, title, description }) => (
            <article className="tier-card" key={icon}>
              <span className={`tier-icon tier-icon--${icon}`} aria-hidden="true" />
              <div>
                <p className="tier-label">{label}</p>
                <h3>{title}</h3>
              </div>
              <p className="tier-description">{description}</p>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}

export default Home;
