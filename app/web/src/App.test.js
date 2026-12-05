import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import App from "./App";
import DatabaseDemo from "./components/DatabaseDemo/DatabaseDemo";

const originalFetch = global.fetch;

afterEach(() => {
  global.fetch = originalFetch;
  jest.restoreAllMocks();
});

function apiResponse(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

test("renders the project homepage", () => {
  render(<App />);
  expect(
    screen.getByRole("heading", { name: /aws 3-tier web app demo/i }),
  ).toBeInTheDocument();
});

test("shows a message when loading transactions fails", async () => {
  global.fetch = jest
    .fn()
    .mockResolvedValue(apiResponse(503, { message: "Database unavailable" }));

  render(<DatabaseDemo />);

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Database unavailable",
  );
});

test("keeps the form and shows the error when the API rejects a transaction", async () => {
  global.fetch = jest
    .fn()
    .mockResolvedValueOnce(
      apiResponse(200, {
        result: [
          { id: 1, amount: "5.00", description: "Existing transaction" },
        ],
      }),
    )
    .mockResolvedValueOnce(
      apiResponse(400, { message: "Invalid amount or description" }),
    );

  render(<DatabaseDemo />);
  await screen.findByText("Existing transaction");

  const amount = screen.getByRole("textbox", { name: "Amount" });
  const description = screen.getByRole("textbox", { name: "Description" });

  fireEvent.change(amount, { target: { value: "abc" } });
  fireEvent.change(description, { target: { value: "P1 test" } });
  fireEvent.click(screen.getByRole("button", { name: "Add transaction" }));

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Invalid amount or description",
  );
  expect(amount).toHaveValue("abc");
  expect(description).toHaveValue("P1 test");
  expect(global.fetch).toHaveBeenCalledTimes(2);
});

test("edits a transaction and deletes it only after confirmation", async () => {
  const row = { id: 1, amount: "5.00", description: "Existing transaction" };
  const edited = { ...row, amount: "8.00", description: "Updated transaction" };
  global.fetch = jest.fn()
    .mockResolvedValueOnce(apiResponse(200, { result: [row] }))
    .mockResolvedValueOnce(apiResponse(200, { id: 1 }))
    .mockResolvedValueOnce(apiResponse(200, { result: [edited] }))
    .mockResolvedValueOnce(apiResponse(200, { id: 1 }))
    .mockResolvedValueOnce(apiResponse(200, { result: [] }));
  jest.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);

  render(<DatabaseDemo />);
  fireEvent.click(await screen.findByRole("button", { name: "Edit transaction 1" }));

  const amount = screen.getByRole("textbox", { name: "Amount" });
  const description = screen.getByRole("textbox", { name: "Description" });
  expect(amount).toHaveValue("5.00");
  expect(description).toHaveValue("Existing transaction");
  fireEvent.change(amount, { target: { value: "8.00" } });
  fireEvent.change(description, { target: { value: "Updated transaction" } });
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

  expect(await screen.findByText("Updated transaction")).toBeInTheDocument();
  expect(global.fetch).toHaveBeenNthCalledWith(2, "/api/transaction/1", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ amount: "8.00", desc: "Updated transaction" }),
  });

  const deleteButton = screen.getByRole("button", { name: "Delete transaction 1" });
  fireEvent.click(deleteButton);
  expect(global.fetch).toHaveBeenCalledTimes(3);
  fireEvent.click(deleteButton);

  expect(global.fetch).toHaveBeenNthCalledWith(4, "/api/transaction/1", { method: "DELETE" });
  await waitFor(() => expect(screen.queryByText("Updated transaction")).not.toBeInTheDocument());
});
