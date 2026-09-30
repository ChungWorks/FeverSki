import {useState} from 'react'
import {View} from 'react-native'
import Animated, {
  Easing,
  useAnimatedStyle,
  useDerivedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated'
import {Trans, useLingui} from '@lingui/react/macro'

import {DEFAULT_CHAT_REACTIONS} from '#/lib/chat-reactions'
import {useA11y} from '#/state/a11y'
import {
  useChatReactions,
  useSetChatReactions,
} from '#/state/preferences/chat-reactions'
import {useEnableSquareButtons} from '#/state/preferences/enable-square-buttons'
import {atoms as a, useTheme, web} from '#/alf'
import {Button, ButtonText} from '#/components/Button'
import * as Dialog from '#/components/Dialog'
import {ReactionEmojiPicker} from '#/components/dms/ReactionEmojiPicker'
import {Text} from '#/components/Typography'

export function CustomizeReactionsDialog({
  control,
}: {
  control: Dialog.DialogControlProps
}) {
  const [session, setSession] = useState(0)

  return (
    <Dialog.Outer
      control={control}
      testID="customizeReactionsDialog"
      onOpen={() => setSession(value => value + 1)}>
      <Dialog.Handle />
      <CustomizeReactionsDialogInner key={session} control={control} />
    </Dialog.Outer>
  )
}

function CustomizeReactionsDialogInner({
  control,
}: {
  control: Dialog.DialogControlProps
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const enableSquareButtons = useEnableSquareButtons()
  const savedReactions = useChatReactions()
  const setChatReactions = useSetChatReactions()
  const [reactions, setReactions] = useState(savedReactions)
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null)

  const replaceReaction = (index: number, emoji: string) => {
    setReactions(current => {
      const next = [...current]
      const existingIndex = next.indexOf(emoji)
      if (existingIndex !== -1) {
        next[existingIndex] = current[index]
      }
      next[index] = emoji
      return next
    })
  }

  return (
    <Dialog.ScrollableInner
      label={l`Customize reactions`}
      style={web({maxWidth: 400})}>
      <View style={[a.gap_lg]}>
        <Text style={[a.text_2xl, a.font_bold]}>
          <Trans>Customize reactions</Trans>
        </Text>
        <View
          style={[
            a.flex_row,
            a.justify_center,
            a.align_center,
            a.self_center,
            a.gap_xs,
            a.p_xs,
            a.px_sm,
            a.mt_2xl,
            enableSquareButtons ? a.rounded_sm : a.rounded_full,
            t.atoms.bg_contrast_50,
          ]}>
          {reactions.map((emoji, index) => (
            <ReactionEmojiPicker
              key={index}
              label={l`Change reaction ${index + 1}, ${emoji}`}
              onOpenChange={open => {
                setSelectedIndex(current =>
                  open ? index : current === index ? null : current,
                )
              }}
              onEmojiSelect={next => replaceReaction(index, next)}>
              <ReactionSlot
                emoji={emoji}
                index={index}
                selected={selectedIndex === index}
                dimmed={selectedIndex !== null && selectedIndex !== index}
              />
            </ReactionEmojiPicker>
          ))}
        </View>
        <Text style={[a.text_md, a.text_center, t.atoms.text_contrast_medium]}>
          <Trans>Tap to replace an emoji</Trans>
        </Text>
        <View style={[a.flex_row, a.align_center, a.justify_between, a.mt_2xl]}>
          <Button
            testID="resetChatReactions"
            label={l`Reset`}
            color="secondary"
            size="large"
            onPress={() => {
              setSelectedIndex(null)
              setReactions([...DEFAULT_CHAT_REACTIONS])
            }}>
            <ButtonText>
              <Trans>Reset</Trans>
            </ButtonText>
          </Button>
          <Button
            testID="saveChatReactions"
            label={l`Save`}
            color="primary"
            size="large"
            onPress={() => control.close(() => setChatReactions(reactions))}>
            <ButtonText>
              <Trans>Save</Trans>
            </ButtonText>
          </Button>
        </View>
      </View>
      <Dialog.Close />
    </Dialog.ScrollableInner>
  )
}

function ReactionSlot({
  emoji,
  index,
  selected,
  dimmed,
}: {
  emoji: string
  index: number
  selected: boolean
  dimmed: boolean
}) {
  const {reduceMotionEnabled} = useA11y()
  const rotation = useDerivedValue(() =>
    selected && !reduceMotionEnabled
      ? withSequence(
          withTiming(-12, {duration: 175, easing: Easing.inOut(Easing.sin)}),
          withRepeat(
            withTiming(12, {
              duration: 350,
              easing: Easing.inOut(Easing.sin),
            }),
            -1,
            true,
          ),
        )
      : withTiming(0, {duration: reduceMotionEnabled ? 0 : 180}),
  )
  const animatedStyle = useAnimatedStyle(() => ({
    opacity: withTiming(dimmed ? 0.3 : 1, {
      duration: reduceMotionEnabled ? 0 : 180,
    }),
    transform: [{rotate: `${rotation.get()}deg`}],
  }))

  return (
    <Animated.View
      testID={`customizeReactionSlot-${index}`}
      style={[
        a.align_center,
        a.justify_center,
        {width: 44, height: 52},
        animatedStyle,
      ]}>
      <Text emoji style={{fontSize: 32}}>
        {emoji}
      </Text>
    </Animated.View>
  )
}
