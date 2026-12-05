const mysql = require("mysql2/promise");
const dbConfig = require("./DbConfig");

const pool = mysql.createPool(dbConfig);

async function execute(sql, values = []) {
  const [result] = await pool.execute(sql, values);
  return result;
}

module.exports = {
  addTransaction(amount, description) {
    return execute(
      "INSERT INTO transactions (amount, description) VALUES (?, ?)",
      [amount, description],
    );
  },

  getAllTransactions() {
    return execute("SELECT id, amount, description FROM transactions");
  },

  findTransactionById(id) {
    return execute(
      "SELECT id, amount, description FROM transactions WHERE id = ?",
      [id],
    );
  },

  updateTransaction(id, amount, description) {
    return execute(
      "UPDATE transactions SET amount = ?, description = ? WHERE id = ?",
      [amount, description, id],
    );
  },

  deleteTransactionById(id) {
    return execute("DELETE FROM transactions WHERE id = ?", [id]);
  },

  async checkReadiness() {
    await pool.query({
      sql: "SELECT id FROM transactions LIMIT 0",
      timeout: 2000,
    });
  },
};
