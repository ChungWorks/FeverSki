import {View} from 'react-native'

import {EmojiPopup} from '#/components/dms/EmojiPopup'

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
  return (
    <EmojiPopup
      onEmojiSelected={emoji => {
        onEmojiSelect(emoji)
        onOpenChange(false)
      }}>
      <View
        onTouchEnd={() => onOpenChange(true)}
        accessible
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={undefined}>
        {children}
      </View>
    </EmojiPopup>
  )
}
