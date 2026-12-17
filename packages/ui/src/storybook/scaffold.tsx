import { ErrorBoundary, type ValidComponent } from "solid-js"
import { Dynamic } from "solid-js/web"

// The lab mocks render story modules picked at runtime: a module's exports are arbitrary values,
// so the harness must probe and cast them. The ErrorBoundary render below catches a bad pick.
// oxlint-disable-next-line anti-slop/no-unknown-parameters -- module exports are arbitrary values with no schema to parse
function isCallable(value: unknown): boolean {
  // oxlint-disable-next-line anti-slop/no-runtime-typeof -- module exports are arbitrary values with no schema to parse
  return typeof value === "function"
}

// oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- a story module's exports are arbitrary until picked
function pick(mod: Record<string, unknown>, name?: string) {
  if (name && isCallable(mod[name])) return mod[name]

  if (isCallable(mod.default)) return mod.default

  const preferred = Object.keys(mod)
    .filter((k) => k[0] && k[0] === k[0].toUpperCase())
    .find((k) => isCallable(mod[k]))

  if (preferred) return mod[preferred]

  const first = Object.keys(mod).find((k) => isCallable(mod[k]))

  if (first) return mod[first]

  return () => {
    return (
      <div data-component="storybook-missing">
        <div>Missing component export.</div>
        <div style="opacity:0.7;font-size:12px">Exports: {Object.keys(mod).join(", ") || "(none)"}</div>
      </div>
    )
  }
}

export function create(input: {
  title: string
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- story modules export arbitrary values; pick() narrows them
  mod: Record<string, unknown>
  name?: string
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- story args are the story's own arbitrary props
  args?: Record<string, unknown>
}) {
  // SAFETY: pick() only returns callables from the module, and the ErrorBoundary render below
  // catches a pick that still fails to render as a component.
  const component = pick(input.mod, input.name) as ValidComponent

  return {
    meta: {
      title: input.title,
      component,
    },
    Basic: {
      args: input.args ?? {},
      // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- story args are the story's own arbitrary props
      render: (args: Record<string, unknown>) => {
        return (
          <ErrorBoundary
            fallback={(err) => {
              return (
                <pre data-component="storybook-error" style="white-space:pre-wrap">
                  {String(err)}
                </pre>
              )
            }}
          >
            <Dynamic component={component} {...args} />
          </ErrorBoundary>
        )
      },
    },
  }
}
