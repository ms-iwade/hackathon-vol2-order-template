// 3点セット（EventBridge ルール + SQS[DLQ付き] + コンシューマ Lambda）= 機能1個 を定型化するコンストラクト。
// コンシューマ追加はこのコンストラクトを backend.ts で1インスタンス追加するだけでよい。
import { Duration } from "aws-cdk-lib";
import { IEventBus, Rule } from "aws-cdk-lib/aws-events";
import { SqsQueue } from "aws-cdk-lib/aws-events-targets";
import { IFunction } from "aws-cdk-lib/aws-lambda";
import { SqsEventSource } from "aws-cdk-lib/aws-lambda-event-sources";
import { Queue } from "aws-cdk-lib/aws-sqs";
import { Construct } from "constructs";

export interface EventConsumerProps {
  eventBus: IEventBus;
  detailTypes: string[];
  handler: IFunction;
}

export class EventConsumer extends Construct {
  public readonly queue: Queue;
  public readonly deadLetterQueue: Queue;

  constructor(scope: Construct, id: string, props: EventConsumerProps) {
    super(scope, id);

    this.deadLetterQueue = new Queue(this, "Dlq", { retentionPeriod: Duration.days(14) });

    this.queue = new Queue(this, "Queue", {
      visibilityTimeout: Duration.seconds(30),
      deadLetterQueue: { queue: this.deadLetterQueue, maxReceiveCount: 3 },
    });

    new Rule(this, "Rule", {
      eventBus: props.eventBus,
      eventPattern: { detailType: props.detailTypes },
      targets: [new SqsQueue(this.queue)],
    });

    props.handler.addEventSource(new SqsEventSource(this.queue, { reportBatchItemFailures: true }));
  }
}
