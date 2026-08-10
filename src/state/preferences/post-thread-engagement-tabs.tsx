import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react'

import * as persisted from '#/state/persisted'

type StateContext = boolean
type SetContext = (value: boolean) => void

const stateContext = createContext<StateContext>(
  Boolean(persisted.defaults.postThreadEngagementTabs),
)
const setContext = createContext<SetContext>((_: boolean) => {})

export function Provider({children}: {children: ReactNode}) {
  const [state, setState] = useState(
    Boolean(persisted.get('postThreadEngagementTabs')),
  )

  const setStateWrapped = useCallback(
    (value: persisted.Schema['postThreadEngagementTabs']) => {
      setState(Boolean(value))
      void persisted.write('postThreadEngagementTabs', value)
    },
    [],
  )

  useEffect(() => {
    return persisted.onUpdate('postThreadEngagementTabs', nextValue => {
      setState(Boolean(nextValue))
    })
  }, [])

  return (
    <stateContext.Provider value={state}>
      <setContext.Provider value={setStateWrapped}>
        {children}
      </setContext.Provider>
    </stateContext.Provider>
  )
}

export const usePostThreadEngagementTabs = () => useContext(stateContext)
export const useSetPostThreadEngagementTabs = () => useContext(setContext)
