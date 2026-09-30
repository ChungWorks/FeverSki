import {
  createContext,
  type PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react'

import {DEFAULT_CHAT_REACTIONS} from '#/lib/chat-reactions'
import * as persisted from '#/state/persisted'

type StateContext = persisted.Schema['chatReactions']
type SetContext = (v: persisted.Schema['chatReactions']) => void

const stateContext = createContext<StateContext>(
  persisted.defaults.chatReactions,
)
const setContext = createContext<SetContext>(
  (_: persisted.Schema['chatReactions']) => {},
)

export function Provider({children}: PropsWithChildren<{}>) {
  const [state, setState] = useState(persisted.get('chatReactions'))

  const setStateWrapped = useCallback(
    (chatReactions: persisted.Schema['chatReactions']) => {
      setState(chatReactions)
      void persisted.write('chatReactions', chatReactions)
    },
    [setState],
  )

  useEffect(() => {
    return persisted.onUpdate('chatReactions', nextChatReactions => {
      setState(nextChatReactions)
    })
  }, [setStateWrapped])

  return (
    <stateContext.Provider value={state}>
      <setContext.Provider value={setStateWrapped}>
        {children}
      </setContext.Provider>
    </stateContext.Provider>
  )
}

export function useChatReactions() {
  return useContext(stateContext) ?? DEFAULT_CHAT_REACTIONS
}

export function useSetChatReactions() {
  return useContext(setContext)
}
