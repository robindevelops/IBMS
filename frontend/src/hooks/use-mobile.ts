import * as React from "react"

const MOBILE_BREAKPOINT = 768
const TABLET_MAX_BREAKPOINT = 1024
const MOBILE_QUERY = `(max-width: ${MOBILE_BREAKPOINT - 1}px)`
const TABLET_QUERY = `(min-width: ${MOBILE_BREAKPOINT}px) and (max-width: ${TABLET_MAX_BREAKPOINT - 1}px)`

function useMediaQuery(query: string) {
  const subscribe = React.useCallback(
    (onChange: () => void) => {
      const mql = window.matchMedia(query)
      mql.addEventListener("change", onChange)
      return () => mql.removeEventListener("change", onChange)
    },
    [query],
  )
  return React.useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  )
}

/** True below the md breakpoint (< 768px, phones). */
export function useIsMobile() {
  return useMediaQuery(MOBILE_QUERY)
}

/** True on tablet widths (768px–1023px, iPad portrait / compact landscape). */
export function useIsTablet() {
  return useMediaQuery(TABLET_QUERY)
}
