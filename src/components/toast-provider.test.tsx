import { act, fireEvent, render, screen } from "@testing-library/react";
import { useUiShellStore } from "@/features/shell/ui-shell-store";
import { ToastProvider } from "./toast-provider";

it("keeps the hovered toast and expires other messages independently", () => {
  vi.useFakeTimers();
  try {
    useUiShellStore.setState({
      toasts: [
        { id: "first", title: "Queued", tone: "info" },
        { id: "second", title: "Saved", tone: "success" },
      ],
    });
    render(<ToastProvider />);
    const [first] = screen.getAllByRole("status");
    fireEvent.mouseEnter(first);
    act(() => vi.advanceTimersByTime(5000));
    expect(screen.queryByText("Saved")).not.toBeInTheDocument();
    expect(first).toBeInTheDocument();
    fireEvent.mouseLeave(first);
    act(() => vi.advanceTimersByTime(5000));
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  } finally {
    vi.useRealTimers();
  }
});
