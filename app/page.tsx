import { Camera } from "lucide-react";
//i have chosen lucide-react icon library, Camera component is only for example


import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { neon } from '@neondatabase/serverless';


async function create(formData: FormData) {
  'use server';
  // Connect to the Neon database
  const sql = neon(`${process.env.DATABASE_URL}`);
  const comment = formData.get('comment');
  // Insert the comment from the form into the Postgres database
  const rawQuery = `INSERT INTO comments (comment) VALUES ($1)`;
  await sql.query(rawQuery, [comment]);
}


function ExampleCard() {
  return (
    <Card className="max-w-sm">
      <CardHeader>
        <CardTitle>Project Overview</CardTitle>
        <CardDescription>
          this is just an example
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form action={create}>
          <input type="text" placeholder="write a comment" name="comment" />
          <button type="submit">Submit</button>
        </form>
      </CardContent>
    </Card>
  )
}
export default function Home() {
  return (
    <div className="flex flex-col flex-1 items-center justify-center bg-zinc-50 font-sans dark:bg-black">
      <Camera />
      <ExampleCard />
    </div>
  );
}

