import { Center, Loader } from '@mantine/core'

// Shown while a lazy page downloads (#467 item 7). role="status" lets screen readers announce it.
export default function PageLoader() {
  return (
    <Center py="xl" role="status" aria-label="Loading page">
      <Loader />
    </Center>
  )
}
