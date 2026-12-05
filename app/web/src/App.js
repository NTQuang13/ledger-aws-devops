import React from "react";
import { HashRouter, Link, NavLink, Route, Switch } from "react-router-dom";
import DatabaseDemo from "./components/DatabaseDemo/DatabaseDemo";
import Home from "./components/Home/Home";
import "./App.css";

function App() {
  return (
    <HashRouter>
      <header className="app-header">
        <div className="app-header-inner">
          <Link to="/" className="app-brand" aria-label="Ledger home">
            <span className="brand-mark" aria-hidden="true" />
            Ledger
          </Link>
          <nav className="app-nav" aria-label="Main navigation">
            <NavLink exact to="/" activeClassName="is-current">
              Overview
            </NavLink>
            <NavLink to="/db" activeClassName="is-current">
              Transactions
            </NavLink>
          </nav>
        </div>
      </header>
      <main className="app-content">
        <Switch>
          <Route path="/db" component={DatabaseDemo} />
          <Route path="/" component={Home} />
        </Switch>
      </main>
    </HashRouter>
  );
}

export default App;
