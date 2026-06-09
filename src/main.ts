import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const port = Number(process.env.PORT ?? 3000);
  const app = await NestFactory.create(AppModule);
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );
  await app.listen(port);
  console.log(`\n✅ Portal Verifier ready: http://localhost:${port}`);
  console.log(`   Admin:    http://localhost:${port}/admin/login.html`);
  console.log(`   Checkout: http://localhost:${port}/checkout.html`);
  console.log(`   API Guide: http://localhost:${port}/merchant/api-guide.html`);
  console.log('   Poller: প্রতি ১০ সেকেন্ডে dashboard reload + payment detect\n');
}
bootstrap();
