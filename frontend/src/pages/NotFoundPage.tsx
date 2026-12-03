import { Anchor, Container, Text, Title } from '@mantine/core'
import { Link } from 'react-router'

export default function NotFoundPage() {
  return (
    <Container size="sm" py="xl">
      <Title order={1} size="h2" tabIndex={-1} style={{ outline: 'none' }}>
        Page not found
      </Title>
      <Text mb="md">This address does not exist in Campus Hub.</Text>
      <Anchor component={Link} to="/">
        Back to the start page
      </Anchor>
    </Container>
  )
}
