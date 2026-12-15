import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

interface MigrationPlaceholderProps {
  title: string;
  phase: string;
  description: string;
}

export function MigrationPlaceholder({
  title,
  phase,
  description,
}: MigrationPlaceholderProps) {
  return (
    <Card className="mx-auto my-8 w-full max-w-xl">
      <CardHeader>
        <p className="md-eyebrow">{phase}</p>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" asChild>
          <a href="/">Ir para o MetaDuel</a>
        </Button>
      </CardContent>
    </Card>
  );
}
