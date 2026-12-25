# Install on AWS

One template creates everything: the site on ECS Fargate behind a load
balancer with HTTPS, a PostgreSQL database on RDS with daily backups, and
a private S3 bucket for pictures. Secrets are made up by AWS and kept in
Secrets Manager, so you never type or see them.

> **Tested so far:** the template passes AWS's own checker (`cfn-lint`). It
> has not yet been run in a real AWS account. If a step fails, please open
> an issue with the message from the Events tab.

What you pay for each month: the load balancer, one small Fargate task, a
`db.t4g.micro` database, three public IP addresses and four secrets. Price
it for your region with the [AWS calculator](https://calculator.aws/)
before you start.

## Before you start

1. **An image to run.** The template uses
   `ghcr.io/solomon2773/openjumpstart:latest`. To run your own build, push
   it to a registry and name it in the Image field.
2. **A domain** you can add records to.
3. **A certificate.** In the AWS console open Certificate Manager, in the
   region you will use, and request a public certificate for your domain.
   Add the record it shows to your domain, wait until the status is
   "Issued", and copy its ARN.

## Create the stack

1. Open CloudFormation, choose **Create stack**, **With new resources**,
   then **Upload a template file**, and pick `deploy/aws/openjumpstart.yaml`.
2. Fill in:
   - **Web address of the site**: your domain, without `https://`.
   - **Certificate**: the ARN from above.
   - **Network (VPC)**: the default VPC is fine.
   - **Subnets**: two or more public subnets in different zones.
3. On the last page, tick the box that says the template creates IAM
   resources, and create the stack. It takes 10 to 15 minutes, mostly the
   database.

Or from a terminal:

```sh
aws cloudformation deploy \
  --stack-name openjumpstart \
  --template-file deploy/aws/openjumpstart.yaml \
  --capabilities CAPABILITY_IAM \
  --parameter-overrides \
    DomainName=www.example.org \
    CertificateArn=arn:aws:acm:us-east-1:123456789012:certificate/... \
    VpcId=vpc-... \
    SubnetIds=subnet-aaa,subnet-bbb
```

## Point your domain at it

Open the stack's **Outputs** tab. Create a CNAME record for your domain
that points at the value of **PointYourDomainHere**. (For a bare domain
such as `example.org`, use an alias record in Route 53, or your DNS
company's equivalent.)

## Create the first account

1. In Secrets Manager, open the secret named in the **SetupTokenSecret**
   output and choose **Retrieve secret value**.
2. Open the **SetupPage** address and enter your details and that value.

Continue with [First steps](first-steps.md).

## Upgrading

Update the stack with a new value in the Image field, for example
`ghcr.io/solomon2773/openjumpstart:1.2.0`. ECS starts the new version,
waits until it is healthy, then stops the old one. If the new one does not
become healthy, it goes back by itself.

## Checking the database's certificate

The template connects to the database with `sslmode=no-verify`: the
connection is encrypted, but the site does not check the database's
certificate. The database accepts connections only from the site's own
security group, so this is a reasonable start. To check the certificate too:

1. Download the certificate bundle for your region from
   <https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/UsingWithRDS.SSL.html>.
2. Store its text as a new secret in Secrets Manager.
3. In the task definition, add that secret as `DATABASE_CA_CERT`, and
   remove `?sslmode=no-verify` from the end of the `DATABASE_URL` secret.

## Removing it

Deleting the stack keeps a final snapshot of the database and keeps the
pictures bucket, so nothing is lost by accident. The database has deletion
protection on; turn that off in RDS first.
