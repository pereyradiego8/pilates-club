import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/app/**/*.{ts,tsx}",
    "./src/components/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        canvas: "#F5F4F0",          // Fondo principal blanco calido / crema muy claro
        surface: "#FFFFFF",         // Tarjetas y modales
        border: "#E6E3DA",          // Bordes sutiles editoriales
        brand: {
          DEFAULT: "#C7C2A5",       // Beige oliva / salvia calido
          hover: "#B3AD8E",         // Hover primario
          foreground: "#262523",    // Contraste sobre boton primario
        },
        ink: {
          DEFAULT: "#262523",       // Texto principal carbon oscuro
          muted: "#6E6B64",         // Texto secundario gris piedra
        },
        status: {
          available: "#5E7D62",     // Verde suave (cupo disponible)
          availableBg: "#EEF3EE",
          waitlist: "#D49B1A",      // Mostaza / dorado (lista de espera y alertas)
          waitlistBg: "#FBF5E6",
          soldout: "#B86B56",       // Terracota suave (agotado / cancelado)
          soldoutBg: "#F9EFEC",
        },
      },
      fontFamily: {
        serif: ["var(--font-serif)", "Georgia", "serif"],
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
      },
      borderRadius: {
        editorial: "1rem",
        pill: "9999px",
      },
      boxShadow: {
        card: "0 2px 18px -6px rgba(38, 37, 35, 0.06)",
        floating: "0 12px 32px -8px rgba(38, 37, 35, 0.14)",
      },
    },
  },
  plugins: [],
};

export default config;