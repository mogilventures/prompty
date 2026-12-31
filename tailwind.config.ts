import type { Config } from "tailwindcss";
import tailwindcssAnimate from "tailwindcss-animate";

export default {
	darkMode: ["class"],
	content: [
		"./pages/**/*.{ts,tsx}",
		"./components/**/*.{ts,tsx}",
		"./app/**/*.{ts,tsx}",
		"./src/**/*.{ts,tsx}",
	],
	prefix: "",
	future: {
		hoverOnlyWhenSupported: true,
	},
	theme: {
		container: {
			center: true,
			padding: {
				DEFAULT: '1rem',
				sm: '1.5rem',
				lg: '2rem',
				xl: '2rem',
			},
			screens: {
				'2xl': '1400px'
			}
		},
		extend: {
			colors: {
				border: 'hsl(var(--border))',
				input: 'hsl(var(--input))',
				ring: 'hsl(var(--ring))',
				background: 'hsl(var(--background))',
				foreground: 'hsl(var(--foreground))',
				primary: {
					DEFAULT: 'hsl(var(--primary))',
					foreground: 'hsl(var(--primary-foreground))'
				},
				secondary: {
					DEFAULT: 'hsl(var(--secondary))',
					foreground: 'hsl(var(--secondary-foreground))'
				},
				destructive: {
					DEFAULT: 'hsl(var(--destructive))',
					foreground: 'hsl(var(--destructive-foreground))'
				},
				muted: {
					DEFAULT: 'hsl(var(--muted))',
					foreground: 'hsl(var(--muted-foreground))'
				},
				accent: {
					DEFAULT: 'hsl(var(--accent))',
					foreground: 'hsl(var(--accent-foreground))'
				},
				popover: {
					DEFAULT: 'hsl(var(--popover))',
					foreground: 'hsl(var(--popover-foreground))'
				},
				highlight: {
					DEFAULT: 'hsl(var(--highlight))',
					foreground: 'hsl(var(--highlight-foreground))'
				},
				card: {
					DEFAULT: 'hsl(var(--card))',
					foreground: 'hsl(var(--card-foreground))'
				},
				success: {
					DEFAULT: 'hsl(var(--success))',
					foreground: 'hsl(var(--success-foreground))'
				},
				warning: {
					DEFAULT: 'hsl(var(--warning))',
					foreground: 'hsl(var(--warning-foreground))'
				}
			},
			fontFamily: {
				sans: ['Figtree', 'system-ui', 'sans-serif'],
				display: ['Gabarito', 'Figtree', 'sans-serif'],
				mono: ['"Martian Mono"', 'ui-monospace', 'monospace']
			},
			borderRadius: {
				sm: '8px',
				md: '10px',
				lg: '12px',
				xl: '16px',
				'2xl': '20px',
				'3xl': '28px'
			},
			boxShadow: {
				sm: 'var(--shadow-1)',
				md: 'var(--shadow-2)',
				lg: 'var(--shadow-3)'
			},
			transitionTimingFunction: {
				out: 'cubic-bezier(0.23, 1, 0.32, 1)',
				'in-out': 'cubic-bezier(0.77, 0, 0.175, 1)',
				drawer: 'cubic-bezier(0.32, 0.72, 0, 1)'
			},
			keyframes: {
				'accordion-down': {
					from: { height: '0' },
					to: { height: 'var(--radix-accordion-content-height)' }
				},
				'accordion-up': {
					from: { height: 'var(--radix-accordion-content-height)' },
					to: { height: '0' }
				},
				shine: {
					'0%': { transform: 'translateX(-100%)' },
					'100%': { transform: 'translateX(200%)' }
				},
				float: {
					'0%': { transform: 'translateY(0)' },
					'50%': { transform: 'translateY(-8px)' },
					'100%': { transform: 'translateY(0)' }
				},
				'hero-reveal': {
					'0%': { opacity: '0', transform: 'translateY(30px) scale(0.95)', filter: 'blur(4px)' },
					'100%': { opacity: '1', transform: 'translateY(0) scale(1)', filter: 'blur(0)' }
				},
				'stat-pulse': {
					'0%, 100%': { textShadow: '0 0 0 hsl(var(--primary) / 0)' },
					'50%': { textShadow: '0 0 10px hsl(var(--primary) / 0.5)' }
				},
				'timer-shake': {
					'0%, 100%': { transform: 'translateX(0)' },
					'10%, 30%, 50%, 70%, 90%': { transform: 'translateX(-2px)' },
					'20%, 40%, 60%, 80%': { transform: 'translateX(2px)' }
				},
				'timer-pulse': {
					'0%, 100%': { transform: 'scale(1)', opacity: '1' },
					'50%': { transform: 'scale(1.05)', opacity: '0.8' }
				},
				confetti: {
					'0%': { transform: 'translateY(0) rotate(0deg)', opacity: '1' },
					'100%': { transform: 'translateY(-100px) rotate(360deg)', opacity: '0' }
				},
				'micro-bounce': {
					'0%, 100%': { transform: 'translateY(0)' },
					'50%': { transform: 'translateY(-2px)' }
				},
				'gentle-glow': {
					'0%, 100%': { boxShadow: '0 0 5px hsl(var(--primary) / 0.3)' },
					'50%': { boxShadow: '0 0 20px hsl(var(--primary) / 0.6)' }
				},
				'ripple': {
					'0%': { transform: 'scale(0)', opacity: '1' },
					'100%': { transform: 'scale(4)', opacity: '0' }
				},
				'draw-checkmark': {
					'0%': { strokeDasharray: '0 50', strokeDashoffset: '0' },
					'100%': { strokeDasharray: '50 0', strokeDashoffset: '0' }
				},
				'secret-rainbow': {
					'0%': { filter: 'hue-rotate(0deg)' },
					'100%': { filter: 'hue-rotate(360deg)' }
				},
				'easter-spin': {
					'0%': { transform: 'rotate(0deg) scale(1)' },
					'50%': { transform: 'rotate(180deg) scale(1.1)' },
					'100%': { transform: 'rotate(360deg) scale(1)' }
				},
				'fade-in': {
					'0%': { opacity: '0', transform: 'translateY(10px)' },
					'100%': { opacity: '1', transform: 'translateY(0)' }
				}
			},
			animation: {
				'accordion-down': 'accordion-down 0.2s ease-out',
				'accordion-up': 'accordion-up 0.2s ease-out',
				shine: 'shine 1.6s linear infinite',
				float: 'float 6s ease-in-out infinite',
				'timer-shake': 'timer-shake 0.5s ease-in-out infinite',
				'timer-pulse': 'timer-pulse 1s ease-in-out infinite',
				confetti: 'confetti 3s ease-out infinite',
				'micro-bounce': 'micro-bounce 0.6s ease-in-out infinite',
				'gentle-glow': 'gentle-glow 2s ease-in-out infinite',
				'ripple': 'ripple 0.6s ease-out',
				'draw-checkmark': 'draw-checkmark 0.6s ease-in-out',
				'secret-rainbow': 'secret-rainbow 2s linear infinite',
				'easter-spin': 'easter-spin 1s ease-in-out',
				'fade-in': 'fade-in 0.5s ease-out forwards',
				'hero-reveal': 'hero-reveal 0.8s ease-out forwards',
				'stat-pulse': 'stat-pulse 2s ease-in-out infinite'
			}
		}
	},
	plugins: [tailwindcssAnimate],
} satisfies Config;
