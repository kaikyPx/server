import { PlayerName } from '@/components/shared/player-name/PlayerName';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Coins, Crown, Gem, Radio, ShieldCheck, Sparkles, XCircle } from 'lucide-react';
import { CACHE_TIMES, queryKeys } from '@/lib/queryClient';
import { toast } from '@/lib/toast';
import { useSession } from '@/features/auth/hooks/useSession';
import { fetchBackendHealth } from '@/features/health/services/health.service';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Separator } from '@/components/ui/separator';

export default function ReactHealthPage() {
  const healthQuery = useQuery({
    queryKey: queryKeys.health,
    queryFn: fetchBackendHealth,
    staleTime: CACHE_TIMES.REALTIME.staleTime,
  });

  const sessionQuery = useSession();

  const backendOnline = healthQuery.data?.ok === true;
  const user = sessionQuery.data;

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-10">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <img
            src="/assets/metaduel-emblem.svg"
            alt="Emblema MetaDuel"
            className="size-12 shrink-0 object-contain"
          />
          <div>
            <p className="md-eyebrow">Fase 0 • Fundação React + Tailwind + shadcn/ui</p>
            <h1 className="md-title-gradient font-serif text-2xl font-bold sm:text-3xl">
              MetaDuel React Health
            </h1>
          </div>
        </div>
        <Badge variant={backendOnline ? 'success' : 'warning'} className="w-fit">
          <Radio className="size-3.5" />
          {healthQuery.isPending
            ? 'Verificando API...'
            : backendOnline
              ? 'Backend Online'
              : 'API Indisponível'}
        </Badge>
      </header>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="size-5 text-gold" />
              Status da Infraestrutura
            </CardTitle>
            <CardDescription>
              Validação de proxy/Express, CSP strict do Helmet e cookie HttpOnly.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Endpoint /health</span>
              {healthQuery.isPending ? (
                <Badge variant="secondary">Verificando...</Badge>
              ) : backendOnline ? (
                <Badge variant="success">
                  <CheckCircle2 className="size-3.5" />
                  OK ({healthQuery.data?.service})
                </Badge>
              ) : (
                <Badge variant="destructive">
                  <XCircle className="size-3.5" />
                  Falha
                </Badge>
              )}
            </div>

            <Separator />

            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Sessão (cookie duel_session)</span>
              {sessionQuery.isPending ? (
                <Badge variant="secondary">Consultando...</Badge>
              ) : user ? (
                <Badge variant="cyan">Autenticado: <PlayerName name={user.username} userId={user.id}/></Badge>
              ) : (
                <Badge variant="outline">Visitante (sem sessão)</Badge>
              )}
            </div>

            {user ? (
              <div className="mt-2 flex flex-wrap gap-2 rounded-lg border border-border/70 bg-obsidian/60 p-3 text-xs">
                <span className="inline-flex items-center gap-1 text-gold-bright">
                  <Coins className="size-3.5 text-gold" />
                  {user.coins.toLocaleString('pt-BR')} Ouro
                </span>
                <span className="inline-flex items-center gap-1 text-[#a8f1f5]">
                  <Gem className="size-3.5 text-cyan-egypt" />
                  {user.diamonds.toLocaleString('pt-BR')} Diamantes
                </span>
                <span className="inline-flex items-center gap-1 text-sand">
                  <Crown className="size-3.5 text-gold" />
                  Rating {user.rating}
                </span>
              </div>
            ) : null}
          </CardContent>
          <CardFooter className="gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                void healthQuery.refetch();
                void sessionQuery.refetch();
              }}
            >
              Revalidar agora
            </Button>
            {!user ? (
              <Button size="sm" variant="cyan" asChild>
                <a href="/login">Ir para Login</a>
              </Button>
            ) : null}
          </CardFooter>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Sparkles className="size-5 text-cyan-egypt" />
              Design System Egípcio
            </CardTitle>
            <CardDescription>
              Componentes shadcn/ui estilizados com tokens semânticos e zero inline styles.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Badge>Ouro Egípcio</Badge>
              <Badge variant="cyan">Energia Lápis</Badge>
              <Badge variant="success">Aprovado</Badge>
              <Badge variant="warning">Atenção</Badge>
              <Badge variant="destructive">Banida</Badge>
            </div>

            <Separator />

            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                onClick={() =>
                  toast({
                    title: 'Notificação CSP-Safe',
                    description: 'Radix Toast funcionando sem injeção de <style> inline.',
                    variant: 'success',
                  })
                }
              >
                Testar Toast
              </Button>

              <Dialog>
                <DialogTrigger asChild>
                  <Button size="sm" variant="outline">
                    Abrir Modal
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Modal do Templo (shadcn/ui)</DialogTitle>
                    <DialogDescription>
                      Diálogo acessível via Radix UI, compatível com a CSP estrita de produção.
                    </DialogDescription>
                  </DialogHeader>
                  <p className="text-sm text-sand">
                    Pronto para servir como base nas Fases 1 a 5 (Login, Console Pegasus, Loja,
                    Deck Lab e Arena de Duelos).
                  </p>
                  <DialogFooter>
                    <Button
                      size="sm"
                      variant="cyan"
                      onClick={() =>
                        toast({
                          title: 'Ação confirmada',
                          description: 'Os tokens do tema egípcio estão ativos.',
                        })
                      }
                    >
                      Confirmar
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>

              <Button size="sm" variant="secondary" asChild>
                <a href="/">Voltar ao MetaDuel</a>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
