"use client";

import { AntdRegistry } from "@ant-design/nextjs-registry";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ConfigProvider, theme as antdTheme } from "antd";
import esES from "antd/locale/es_ES";
import { useEffect, useState } from "react";
import { Toaster } from "sonner";
import { useUiStore } from "@/stores/ui-store";
import { THEME_TOKENS } from "@/modules/users/domain/user-theme";

type AppProvidersProps = {
  children: React.ReactNode;
};

export function AppProviders({ children }: AppProvidersProps) {
  const themeMode = useUiStore((state) => state.themeMode);
  const themePalette = useUiStore((state) => state.themePalette);
  const paletteTokens = THEME_TOKENS[themePalette][themeMode];
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 2 * 60_000,
            gcTime: 15 * 60_000,
            refetchOnWindowFocus: false,
            refetchOnReconnect: false,
            retry: 1,
          },
        },
      }),
  );

  useEffect(() => {
    document.documentElement.dataset.theme = themeMode;
    document.documentElement.dataset.palette = themePalette;
    document.documentElement.style.colorScheme = themeMode;
  }, [themeMode, themePalette]);

  return (
    <AntdRegistry>
      <ConfigProvider
        locale={esES}
        theme={{
          algorithm: themeMode === "dark" ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
          token: {
            colorPrimary: paletteTokens.primary,
            colorInfo: paletteTokens.primary,
            borderRadius: 12,
            colorBgLayout: paletteTokens.layout,
            colorBgContainer: paletteTokens.container,
            colorBorderSecondary: paletteTokens.border,
            fontFamily:
              "var(--font-geist-sans), Inter, ui-sans-serif, system-ui, sans-serif",
          },
          components: {
            Button: { controlHeight: 40, fontWeight: 650 },
            Card: { paddingLG: 22 },
            Menu: {
              itemBorderRadius: 10,
              itemMarginInline: 8,
              darkItemSelectedBg: themeMode === "dark" ? paletteTokens.border : paletteTokens.primary,
            },
          },
        }}
      >
        <QueryClientProvider client={queryClient}>
          {children}
          <Toaster richColors position="top-right" theme={themeMode} />
        </QueryClientProvider>
      </ConfigProvider>
    </AntdRegistry>
  );
}
