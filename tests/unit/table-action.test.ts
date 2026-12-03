// @vitest-environment jsdom
import { createElement } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { TableAction } from "@/components/common/table-action";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("conserva el nombre accesible, muestra solo el icono y ejecuta la acción", async () => {
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  const onClick = vi.fn();
  render(createElement(TableAction, {
    label: "Editar",
    icon: createElement("span", { "aria-hidden": true }, "✎"),
    onClick,
  }));

  const button = screen.getByRole("button", { name: "Editar" });
  expect(button.textContent).toBe("✎");
  fireEvent.focus(button);
  expect((await screen.findByRole("tooltip")).textContent).toBe("Editar");
  fireEvent.click(button);
  expect(onClick).toHaveBeenCalledOnce();
});
