import { NestFactory } from '@nestjs/core';
import { CommandService } from 'nestjs-command';
import { ConfigurationTask } from './tasks/configuration';

async function bootstrap() {
  // Diagnostics must work even when no database or worker has been set up.
  const args = process.argv.slice(2);
  if (!args.length || args.includes('--help') || args.includes('-h')) {
    console.log('Postral commands\n  config:check    Check local configuration\n  refresh         Refresh account tokens\n  run:agent       Start explicitly authorized research');
    return;
  }
  if (args[0] === 'config:check') {
    new ConfigurationTask().create();
    return;
  }
  if (args.includes('run:agent') && process.env.POSTRAL_ALLOW_REMOTE_RESEARCH !== '1') {
    console.error('Remote research requires explicit consent.');
    process.exitCode = 1;
    return;
  }
  const { CommandModule } = await import('./command.module');
  const app = await NestFactory.createApplicationContext(CommandModule, {
    logger: ['error'],
  });

  try {
    await app.select(CommandModule).get(CommandService).exec();
    await app.close();
  } catch (error) {
    console.error(error);
    await app.close();
    process.exit(1);
  }
}

bootstrap();
