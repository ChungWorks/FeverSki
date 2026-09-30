import {useEffect, useEffectEvent} from 'react'
import {Pressable} from 'react-native'

import * as EmojiPicker from '#/components/EmojiPicker'
import * as Menu from '#/components/Menu'

export function ReactionEmojiPicker({
  label,
  children,
  onEmojiSelect,
  onOpenChange,
}: {
  label: string
  children: React.ReactNode
  onEmojiSelect: (emoji: string) => void
  onOpenChange: (open: boolean) => void
}) {
  const control = Menu.useMenuControl()
  const notifyOpenChange = useEffectEvent(onOpenChange)

  useEffect(() => {
    notifyOpenChange(control.isOpen ?? false)
  }, [control.isOpen])

  return (
    <EmojiPicker.Root
      control={control}
      onEmojiSelect={emoji => onEmojiSelect(emoji.native)}>
      <EmojiPicker.Trigger label={label}>
        {({props}) => <Pressable {...props}>{children}</Pressable>}
      </EmojiPicker.Trigger>
      <EmojiPicker.Picker keepOpenWhenShiftHeld={false} />
    </EmojiPicker.Root>
  )
}
