import React, { Component } from "react";
import "./DatabaseDemo.css";

const emptyForm = { editingId: null, text_amt: "", text_desc: "" };

async function requestTransactions(path = "", options) {
  const response = await fetch(`/api/transaction${path}`, options);

  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.message || `Request failed (HTTP ${response.status})`);
  }

  return response.json();
}

class DatabaseDemo extends Component {
  constructor(props) {
    super(props);
    this.amountInput = React.createRef();
    this.handleTextChange = this.handleTextChange.bind(this);
    this.handleButtonClick = this.handleButtonClick.bind(this);
    this.state = {
      transactions: [],
      ...emptyForm,
      error: "",
      loading: true,
      saving: false,
    };
  }

  componentDidMount() {
    this.populateData();
  }

  async populateData() {
    try {
      const data = await requestTransactions();
      if (!Array.isArray(data?.result)) {
        throw new Error("Invalid transaction list");
      }
      this.setState({ transactions: data.result });
    } catch (err) {
      this.setState({ error: `Could not load transactions: ${err.message}` });
    } finally {
      this.setState({ loading: false });
    }
  }

  renderTableData() {
    return this.state.transactions.map(({ id, amount, description }) => {
      return (
        <tr
          key={id}
          className={this.state.editingId === id ? "transaction-editing" : undefined}
        >
          <td className="transaction-id">#{id}</td>
          <td className="transaction-description">{description}</td>
          <td className="transaction-amount">{amount}</td>
          <td className="transaction-actions-cell">
            <div className="transaction-actions">
              <button
                type="button"
                className="row-button"
                aria-label={`Edit transaction ${id}`}
                disabled={this.state.saving}
                onClick={() => this.startEditing(id, amount, description)}
              >
                Edit
              </button>
              <button
                type="button"
                className="row-button row-button--danger"
                aria-label={`Delete transaction ${id}`}
                disabled={this.state.saving}
                onClick={() => this.deleteTransaction(id)}
              >
                Delete
              </button>
            </div>
          </td>
        </tr>
      );
    });
  }

  startEditing(id, amount, description) {
    this.setState(
      { editingId: id, text_amt: String(amount), text_desc: description, error: "" },
      () => this.amountInput.current?.focus(),
    );
  }

  async handleButtonClick(event) {
    event.preventDefault();
    if (this.state.loading || this.state.saving) return;

    const { editingId, text_amt, text_desc } = this.state;
    const editing = editingId !== null;
    this.setState({ saving: true, error: "" });

    try {
      await requestTransactions(editing ? `/${editingId}` : "", {
        method: editing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount: text_amt, desc: text_desc }),
      });

      this.setState(emptyForm);
      await this.populateData();
    } catch (err) {
      const action = editing ? "update" : "add";
      this.setState({ error: `Could not ${action} transaction: ${err.message}` });
    } finally {
      this.setState({ saving: false });
    }
  }

  async deleteTransaction(id) {
    if (!window.confirm(`Delete transaction #${id}?`)) return;

    this.setState({ saving: true, error: "" });
    try {
      await requestTransactions(`/${id}`, { method: "DELETE" });
      this.setState((state) => ({
        ...(state.editingId === id ? emptyForm : {}),
        transactions: state.transactions.filter((transaction) => transaction.id !== id),
      }));
      await this.populateData();
    } catch (err) {
      this.setState({ error: `Could not delete transaction: ${err.message}` });
    } finally {
      this.setState({ saving: false });
    }
  }

  handleTextChange(e) {
    this.setState({ [e.target.name]: e.target.value });
  }

  render() {
    const { editingId, error, loading, saving, transactions } = this.state;
    const editing = editingId !== null;

    return (
      <section aria-labelledby="transactions-title">
        <header className="transactions-header">
          <h1 id="transactions-title">Transactions</h1>
          <p>Manage records stored in your application database.</p>
        </header>

        {error && <p className="transaction-error" role="alert">{error}</p>}

        <div className="transactions-grid">
          <section className="transaction-panel transaction-editor" aria-labelledby="editor-title">
            <h2 id="editor-title">{editing ? `Edit transaction #${editingId}` : "New transaction"}</h2>
            <form className="transaction-form" onSubmit={this.handleButtonClick}>
              <div className="transaction-field">
                <label htmlFor="transaction-amount">Amount</label>
                <input
                  id="transaction-amount"
                  type="text"
                  inputMode="decimal"
                  name="text_amt"
                  placeholder="0.00"
                  ref={this.amountInput}
                  disabled={saving}
                  value={this.state.text_amt}
                  onChange={this.handleTextChange}
                />
              </div>
              <div className="transaction-field">
                <label htmlFor="transaction-description">Description</label>
                <input
                  id="transaction-description"
                  type="text"
                  name="text_desc"
                  placeholder="e.g. Office supplies"
                  maxLength={255}
                  disabled={saving}
                  value={this.state.text_desc}
                  onChange={this.handleTextChange}
                />
              </div>
              <div className="transaction-form-actions">
                <button className="app-button" type="submit" disabled={loading || saving}>
                  {editing ? "Save changes" : "Add transaction"}
                </button>
                {editing && (
                  <button
                    className="app-button app-button--secondary"
                    type="button"
                    disabled={saving}
                    onClick={() => this.setState({ ...emptyForm, error: "" })}
                  >
                    Cancel
                  </button>
                )}
              </div>
            </form>
          </section>

          <section className="transaction-panel transaction-records" aria-labelledby="records-title">
            <header className="records-header">
              <h2 id="records-title">Transaction records</h2>
              {transactions.length > 0 && (
                <span className="record-count">
                  {transactions.length} {transactions.length === 1 ? "record" : "records"}
                </span>
              )}
            </header>
            {transactions.length > 0 ? (
              <div
                className="transactions-table-scroll"
                tabIndex={0}
                role="region"
                aria-labelledby="records-title"
              >
                <table className="transactions-table" aria-labelledby="records-title">
                  <thead>
                    <tr>
                      <th scope="col">ID</th>
                      <th scope="col">Description</th>
                      <th scope="col" className="transaction-amount">Amount</th>
                      <th scope="col" className="transaction-actions-cell">Actions</th>
                    </tr>
                  </thead>
                  <tbody>{this.renderTableData()}</tbody>
                </table>
              </div>
            ) : (
              <p className="records-empty" role="status">
                {loading ? "Loading transactions…" : error ? "No records to display." : "Add a transaction to see it here."}
              </p>
            )}
          </section>
        </div>
      </section>
    );
  }
}

export default DatabaseDemo;
