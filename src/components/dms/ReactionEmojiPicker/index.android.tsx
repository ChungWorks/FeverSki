import {View} from 'react-native'
import {useLingui} from '@lingui/react/macro'

import {Button} from '#/components/Button'
import * as Dialog from '#/components/Dialog'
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
  const {t: l} = useLingui()
  const control = Dialog.useDialogControl()

  return (
    <>
      <Button label={label} onPress={control.open}>
        <View>{children}</View>
      </Button>
      <Dialog.Outer
        control={control}
        onOpen={() => onOpenChange(true)}
        onClose={() => onOpenChange(false)}>
        <Dialog.Handle />
        <Dialog.Inner label={l`Choose an emoji`}>
          <View style={{height: 350}}>
            <EmojiPopup
              onEmojiSelected={emoji => {
                control.close(() => onEmojiSelect(emoji))
              }}>
              {null}
            </EmojiPopup>
          </View>
        </Dialog.Inner>
      </Dialog.Outer>
    </>
  )
}
