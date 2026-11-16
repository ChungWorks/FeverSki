import {useState} from 'react'
import {View} from 'react-native'
import {Trans, useLingui} from '@lingui/react/macro'
import {useMutation} from '@tanstack/react-query'

import {useAppviewClient, useSession} from '#/state/session'
import {atoms as a} from '#/alf'
import {Admonition} from '#/components/Admonition'
import {Button, ButtonText} from '#/components/Button'
import * as Dialog from '#/components/Dialog'
import * as Toast from '#/components/Toast'
import {Text} from '#/components/Typography'
import {com} from '#/lexicons'

export function PrivatePostAppealDialog({
  control,
}: {
  control: Dialog.DialogControlProps
}) {
  const {t: l} = useLingui()

  return (
    <Dialog.Outer control={control}>
      <Dialog.Handle />
      <Dialog.ScrollableInner label={l`Appeal private posts ban`}>
        <Inner control={control} />
        <Dialog.Close />
      </Dialog.ScrollableInner>
    </Dialog.Outer>
  )
}

function Inner({control}: {control: Dialog.DialogControlProps}) {
  const {t: l} = useLingui()
  const client = useAppviewClient()
  const {currentAccount} = useSession()
  const [details, setDetails] = useState('')
  const {mutate, isPending, isError} = useMutation({
    mutationFn: async () => {
      if (!currentAccount || !details.trim()) {
        throw new Error('Missing appeal account or details')
      }
      await client.call(
        com.atproto.moderation.createReport,
        {
          reasonType: com.atproto.moderation.defs.reasonAppeal.value,
          reason: `Appeal privatevessel-banned: ${details.trim()}`,
          subject: {
            $type: 'com.atproto.admin.defs#repoRef',
            did: currentAccount.did,
          },
        },
        {
          service: 'did:plc:nsl2x6tgtkcasyhwrj4k24sm#atproto_labeler',
          validateResponse: false,
          strictResponseProcessing: false,
        },
      )
    },
    onSuccess: () => {
      control.close(() => {
        Toast.show(l`Appeal submitted`, {type: 'success'})
      })
    },
  })

  return (
    <View style={[a.gap_md]}>
      <Text style={[a.text_2xl, a.font_bold]}>
        <Trans>Appeal private posts ban</Trans>
      </Text>
      <Text style={[a.text_md, a.leading_snug]}>
        <Trans>
          Explain why you think your ban should be reviewed. Your
          appeal will be sent to labeler.tenna.party.
        </Trans>
      </Text>
      {isError && (
        <Admonition type="error">
          <Trans>Failed to submit appeal. Please try again.</Trans>
        </Admonition>
      )}
      <Dialog.Input
        label={l`Appeal details`}
        value={details}
        onChangeText={setDetails}
        multiline
        numberOfLines={4}
        maxLength={1000}
        editable={!isPending}
      />
      <Button
        testID="submitPrivatePostAppeal"
        label={l`Submit appeal`}
        color="primary"
        size="large"
        disabled={isPending || !currentAccount || !details.trim()}
        onPress={() => mutate()}>
        <ButtonText>{isPending ? l`Submitting…` : l`Submit appeal`}</ButtonText>
      </Button>
    </View>
  )
}
